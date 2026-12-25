//! Sync while the app is open: the Google sign-in, the access token, and a
//! loop that sends changes shortly after they happen and looks for the other
//! devices' changes every couple of minutes. Nothing runs unless the user
//! turned sync on (Configurações → Sincronização).

use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use super::blobs;
use super::drive::Drive;
use super::engine;
use super::google;
use super::remote::SyncError;
use super::run::{self, Context, Report};
use crate::database::Database;

const TICK: Duration = Duration::from_secs(5);
/// Look for the other devices' changes this often while the app is open.
const PULL_EVERY_MS: i64 = 120_000;
/// Send once typing has paused this long…
const QUIET_MS: i64 = 15_000;
/// …or once the oldest unsent change is this old.
const AT_MOST_MS: i64 = 60_000;

fn now() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

#[derive(Default)]
pub struct SyncState {
    round: tokio::sync::Mutex<()>,
    running: AtomicBool,
    kick: AtomicBool,
    access: Mutex<Option<(String, i64)>>,
    pending_connect: Mutex<Option<Arc<AtomicBool>>>,
    last_error: Mutex<Option<(SyncError, i64)>>,
    retry_at: AtomicI64,
    failures: AtomicI64,
    newer_elsewhere: AtomicBool,
    files: tokio::sync::Mutex<()>,
    files_running: AtomicBool,
    /// The phone is on mobile data: files wait for Wi-Fi.
    files_wait_wifi: AtomicBool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceView {
    pub id: String,
    pub name: String,
    pub platform: String,
    pub last_seen_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ErrorView {
    pub code: &'static str,
    pub message: String,
    pub at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusView {
    /// This build has the Google project configured.
    pub available: bool,
    pub enabled: bool,
    pub account: Option<String>,
    pub running: bool,
    pub pending: i64,
    pub last_ok_at: Option<i64>,
    pub error: Option<ErrorView>,
    pub newer_elsewhere: bool,
    pub devices: Vec<DeviceView>,
    pub files: FilesView,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FilesView {
    /// The person chose to carry files too (this device).
    pub enabled: bool,
    pub running: bool,
    pub waiting_wifi: bool,
    pub last: Option<blobs::FilesReport>,
}

fn meta(db: &Database, key: &str) -> Option<String> {
    db.with(|c| engine::meta(c, key)).ok().flatten()
}

fn enabled(db: &Database) -> bool {
    meta(db, "sync.enabled").as_deref() == Some("1")
}

pub fn files_enabled(db: &Database) -> bool {
    meta(db, "sync.files").as_deref() == Some("1")
}

pub fn status(app: &AppHandle) -> StatusView {
    let state = app.state::<Arc<SyncState>>();
    let db = app.state::<Arc<Database>>();
    let devices = db
        .with(|c| {
            let me = engine::device_id(c)?.unwrap_or_default();
            let mut stmt = c.prepare("SELECT id, name, platform, last_seen_at FROM sync_devices WHERE id <> ?1 ORDER BY last_seen_at DESC")?;
            let rows = stmt
                .query_map([me], |r| Ok(DeviceView { id: r.get(0)?, name: r.get(1)?, platform: r.get(2)?, last_seen_at: r.get(3)? }))?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(rows)
        })
        .unwrap_or_default();
    let on = enabled(&db);
    let error = state.last_error.lock().unwrap().as_ref().map(|(e, at)| ErrorView { code: e.code(), message: e.message().to_string(), at: *at });
    StatusView {
        available: google::client_id().is_some(),
        enabled: on,
        account: if on { meta(&db, "sync.account") } else { None },
        running: state.running.load(Ordering::SeqCst),
        pending: db.with(|c| engine::pending_count(c)).unwrap_or(0),
        last_ok_at: meta(&db, "sync.last_ok").and_then(|v| v.parse().ok()),
        error,
        newer_elsewhere: state.newer_elsewhere.load(Ordering::SeqCst),
        devices: if on { devices } else { vec![] },
        files: FilesView {
            enabled: files_enabled(&db),
            running: state.files_running.load(Ordering::SeqCst),
            waiting_wifi: state.files_wait_wifi.load(Ordering::SeqCst),
            last: meta(&db, "files.last").and_then(|v| serde_json::from_str(&v).ok()),
        },
    }
}

// ─── Refresh token in the OS vault (computer only) ───────────────────────────

#[cfg(desktop)]
mod vault {
    const ACCOUNT: &str = "sync.google";

    fn entry() -> Result<keyring::Entry, String> {
        keyring::Entry::new(crate::ai::vault::SERVICE, ACCOUNT).map_err(|e| format!("cofre do sistema indisponível: {e}"))
    }
    pub fn get() -> Result<Option<String>, String> {
        match entry()?.get_password() {
            Ok(s) => Ok(Some(s)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(format!("não foi possível ler o cofre do sistema: {e}")),
        }
    }
    pub fn set(secret: &str) -> Result<(), String> {
        entry()?.set_password(secret).map_err(|e| format!("não foi possível gravar no cofre do sistema: {e}"))
    }
    pub fn delete() -> Result<(), String> {
        match entry()?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(format!("não foi possível apagar do cofre do sistema: {e}")),
        }
    }
}

fn cached(state: &SyncState) -> Option<String> {
    state.access.lock().unwrap().as_ref().filter(|(_, exp)| *exp - now() > 120_000).map(|(t, _)| t.clone())
}

fn remember(state: &SyncState, token: &str, expires_in_s: i64) {
    let life = if expires_in_s > 0 { expires_in_s * 1000 } else { 50 * 60_000 };
    *state.access.lock().unwrap() = Some((token.to_string(), now() + life));
}

/// An access token for the Drive API, without asking the user anything.
async fn access_token(app: &AppHandle, client: &reqwest::Client) -> Result<String, SyncError> {
    let state = app.state::<Arc<SyncState>>();
    if let Some(t) = cached(&state) {
        return Ok(t);
    }
    #[cfg(desktop)]
    {
        let _ = &app;
        let refresh = vault::get()
            .map_err(SyncError::Other)?
            .ok_or_else(|| SyncError::Auth("Conecte a sua conta Google para sincronizar.".into()))?;
        let t = google::refresh(client, &refresh).await?;
        remember(&state, &t.access_token, t.expires_in);
        Ok(t.access_token)
    }
    #[cfg(mobile)]
    {
        let _ = client;
        let db = app.state::<Arc<Database>>();
        let t = super::android::token(app, false, meta(&db, "sync.account")).await?;
        remember(&state, &t, 0);
        Ok(t)
    }
}

/// Signs in (browser on the computer, Google's own sheet on Android) and turns sync on.
pub async fn connect(app: &AppHandle) -> Result<String, SyncError> {
    if google::client_id().is_none() {
        return Err(SyncError::Other("Esta versão do IMUNIXX ainda não tem a sincronização configurada.".into()));
    }
    let state = app.state::<Arc<SyncState>>().inner().clone();
    let client = google::client()?;

    #[cfg(desktop)]
    let token = {
        use crate::ai::oauth::{self, Callback};
        use tauri_plugin_opener::OpenerExt;
        let callback = Callback::bind_ip().await.map_err(SyncError::Other)?;
        let verifier = oauth::random_token(48).map_err(SyncError::Other)?;
        let st = oauth::random_token(16).map_err(SyncError::Other)?;
        let id = google::client_id().unwrap_or_default();
        let url = google::auth_url(id, &callback.url, &oauth::challenge(&verifier), &st);
        let redirect = callback.url.clone();
        let cancel = Arc::new(AtomicBool::new(false));
        if let Some(prev) = state.pending_connect.lock().unwrap().replace(cancel.clone()) {
            prev.store(true, Ordering::SeqCst);
        }
        app.opener()
            .open_url(url, None::<&str>)
            .map_err(|e| SyncError::Other(format!("não foi possível abrir o navegador: {e}")))?;
        let code = callback.code(oauth::WAIT, cancel.clone()).await;
        {
            let mut p = state.pending_connect.lock().unwrap();
            if p.as_ref().is_some_and(|c| Arc::ptr_eq(c, &cancel)) {
                *p = None;
            }
        }
        let code = code.map_err(SyncError::Other)?;
        let t = google::exchange(&client, &code, &verifier, &redirect).await?;
        if !t.scope.split(' ').any(|s| s == google::SCOPE) {
            return Err(SyncError::Other(
                "O Google não deu acesso à pasta do IMUNIXX. Conecte de novo e deixe marcada a permissão do Google Drive.".into(),
            ));
        }
        let refresh = t
            .refresh_token
            .clone()
            .ok_or_else(|| SyncError::Other("O Google não confirmou o acesso contínuo. Conecte de novo.".into()))?;
        vault::set(&refresh).map_err(SyncError::Other)?;
        remember(&state, &t.access_token, t.expires_in);
        t.access_token
    };

    #[cfg(mobile)]
    let token = {
        let t = super::android::token(app, true, None).await?;
        remember(&state, &t, 0);
        t
    };

    let account = Drive { client, token }.account().await?;
    let db = app.state::<Arc<Database>>();
    db.with(|c| {
        // Another Google account means another folder: start the exchange over.
        if engine::meta(c, "sync.account")?.is_some_and(|prev| prev != account) {
            engine::reset_exchange(c)?;
            c.execute("DELETE FROM sync_devices WHERE is_current = 0", [])?;
        }
        engine::set_meta(c, "sync.account", Some(&account))?;
        engine::set_meta(c, "sync.enabled", Some("1"))
    })
    .map_err(SyncError::from)?;
    *state.last_error.lock().unwrap() = None;
    state.retry_at.store(0, Ordering::SeqCst);
    state.kick.store(true, Ordering::SeqCst);
    log::info!("sync connected");
    Ok(account)
}

pub fn cancel_connect(app: &AppHandle) {
    if let Some(c) = app.state::<Arc<SyncState>>().pending_connect.lock().unwrap().take() {
        c.store(true, Ordering::SeqCst);
    }
}

/// Turns sync off here and removes the sign-in. The files in the user's Drive
/// stay (other devices may still use them); Google lets the user delete them
/// in Drive → Configurações → Gerenciar apps.
pub async fn disconnect(app: &AppHandle) -> Result<(), SyncError> {
    let state = app.state::<Arc<SyncState>>().inner().clone();
    let _round = state.round.lock().await;
    let client = google::client()?;
    #[cfg(desktop)]
    {
        if let Ok(Some(refresh)) = vault::get() {
            google::revoke(&client, &refresh).await;
        }
        vault::delete().map_err(SyncError::Other)?;
    }
    #[cfg(mobile)]
    if let Some(t) = cached(&state) {
        google::revoke(&client, &t).await;
    }
    *state.access.lock().unwrap() = None;
    *state.last_error.lock().unwrap() = None;
    let db = app.state::<Arc<Database>>();
    db.with(|c| engine::set_meta(c, "sync.enabled", None)).map_err(SyncError::from)?;
    log::info!("sync disconnected");
    Ok(())
}

pub fn kick(app: &AppHandle) {
    let state = app.state::<Arc<SyncState>>();
    state.kick.store(true, Ordering::SeqCst);
    state.retry_at.store(0, Ordering::SeqCst);
}

fn device_label() -> (String, String) {
    let os = std::env::consts::OS;
    let name = match os {
        "windows" => "Computador com Windows",
        "android" => "Celular Android",
        "macos" => "Mac",
        "ios" => "iPhone",
        _ => "Computador com Linux",
    };
    (name.to_string(), os.to_string())
}

/// One round now. Returns None when another round is already running.
pub async fn round(app: &AppHandle) -> Result<Option<Report>, SyncError> {
    let state = app.state::<Arc<SyncState>>().inner().clone();
    let db = app.state::<Arc<Database>>().inner().clone();
    let Ok(_guard) = state.round.try_lock() else { return Ok(None) };
    if !enabled(&db) {
        return Err(SyncError::Other("A sincronização está desligada.".into()));
    }
    state.running.store(true, Ordering::SeqCst);
    let _ = app.emit("sync-status", ());
    let result = async {
        let client = google::client()?;
        let token = access_token(app, &client).await?;
        let (device_name, platform) = device_label();
        let ctx = Context { device_name, platform, app_version: app.package_info().version.to_string(), now: now() };
        run::run_once(&db, &Drive { client, token }, &ctx).await
    }
    .await;
    state.running.store(false, Ordering::SeqCst);
    match &result {
        Ok(report) => {
            *state.last_error.lock().unwrap() = None;
            state.failures.store(0, Ordering::SeqCst);
            state.retry_at.store(0, Ordering::SeqCst);
            state.newer_elsewhere.store(report.newer_elsewhere, Ordering::SeqCst);
            if report.applied.rows > 0 {
                let _ = app.emit("sync-changed", &report.applied.tables);
            }
            if report.applied.rows > 0 || report.sent > 0 {
                log::info!("sync: {} received, {} sent", report.applied.rows, report.sent);
            }
            if files_enabled(&db) {
                let app = app.clone();
                tauri::async_runtime::spawn(async move { files_pass(&app).await });
            }
        }
        Err(e) => {
            log::warn!("sync failed ({}): {}", e.code(), e.message());
            if matches!(e, SyncError::Auth(_)) {
                *state.access.lock().unwrap() = None;
            }
            let n = state.failures.fetch_add(1, Ordering::SeqCst) + 1;
            let wait = match e {
                SyncError::Offline(_) => (30_000i64 << n.min(5)).min(15 * 60_000),
                SyncError::Auth(_) => 60 * 60_000,
                SyncError::Other(_) => 5 * 60_000,
            };
            state.retry_at.store(now() + wait, Ordering::SeqCst);
            *state.last_error.lock().unwrap() = Some((e.clone(), now()));
        }
    }
    let _ = app.emit("sync-status", ());
    result.map(Some)
}

// ─── Files (0.16, optional) ──────────────────────────────────────────────────

/// Sends and fetches files after a round, in the background: the rows keep
/// syncing while a video goes up. On a phone, only on Wi-Fi.
async fn files_pass(app: &AppHandle) {
    let state = app.state::<Arc<SyncState>>().inner().clone();
    let db = app.state::<Arc<Database>>().inner().clone();
    let Ok(_guard) = state.files.try_lock() else { return };
    #[cfg(mobile)]
    {
        let wifi = crate::media::android::network(app).await.map(|n| n.connected && !n.metered).unwrap_or(false);
        state.files_wait_wifi.store(!wifi, Ordering::SeqCst);
        if !wifi {
            let _ = app.emit("sync-status", ());
            return;
        }
    }
    state.files_running.store(true, Ordering::SeqCst);
    let _ = app.emit("sync-status", ());
    let result = async {
        let client = google::client()?;
        let token = access_token(app, &client).await?;
        let me = db.with(|c| engine::device_id(c))?.unwrap_or_default();
        let drive = Drive { client, token };
        let fa = device_files(app)?;
        blobs::files_round(&db, &drive, &fa, &me, now()).await
    }
    .await;
    state.files_running.store(false, Ordering::SeqCst);
    let report = match result {
        Ok(r) => r,
        Err(e) => {
            log::warn!("files sync failed: {}", e.message());
            blobs::FilesReport { at: now(), error: Some(e.message().to_string()), ..Default::default() }
        }
    };
    if report.uploaded + report.downloaded + report.removed > 0 {
        log::info!("files: {} sent, {} received, {} removed", report.uploaded, report.downloaded, report.removed);
        let _ = app.emit("sync-changed", ());
        kick(app);
    }
    if let Ok(text) = serde_json::to_string(&report) {
        let _ = db.with(|c| engine::set_meta(c, "files.last", Some(&text)));
    }
    let _ = app.emit("sync-status", ());
}

/// Turns carrying files on or off on this device.
pub fn set_files(app: &AppHandle, on: bool) -> Result<(), SyncError> {
    let db = app.state::<Arc<Database>>().inner().clone();
    db.with(|c| engine::set_meta(c, "sync.files", if on { Some("1") } else { None }))?;
    if on {
        kick(app);
    }
    let _ = app.emit("sync-status", ());
    Ok(())
}

#[cfg(desktop)]
fn device_files(app: &AppHandle) -> Result<blobs::DesktopFiles, SyncError> {
    let paths = app.path();
    let keep = paths
        .document_dir()
        .or_else(|_| paths.app_data_dir())
        .map_err(|e| SyncError::Other(e.to_string()))?
        .join("IMUNIXX")
        .join("Arquivos de outros aparelhos");
    let temp = paths.app_cache_dir().map_err(|e| SyncError::Other(e.to_string()))?.join("sync-arquivos");
    Ok(blobs::DesktopFiles { keep_dir: keep, temp })
}

#[cfg(mobile)]
fn device_files(app: &AppHandle) -> Result<PhoneFiles, SyncError> {
    let temp = app.path().app_cache_dir().map_err(|e| SyncError::Other(e.to_string()))?.join("sync-arquivos");
    Ok(PhoneFiles { app: app.clone(), temp })
}

/// The phone: files are content addresses read through Android; copies go to
/// Download/IMUNIXX.
#[cfg(mobile)]
pub struct PhoneFiles {
    app: AppHandle,
    temp: std::path::PathBuf,
}

#[cfg(mobile)]
impl blobs::FileAccess for PhoneFiles {
    async fn readable(&self, path: &str) -> Option<blobs::Readable> {
        let uri = crate::media::content_uri(path)?;
        let facts = crate::media::android::info(&self.app, uri).await.ok().filter(|f| f.exists)?;
        if facts.size as u64 > blobs::MAX_FILE {
            return None;
        }
        let copied = crate::media::android::copy_to_cache(&self.app, uri, blobs::MAX_FILE).await.ok()?;
        Some(blobs::Readable { path: copied.path.into(), size: copied.size.max(0) as u64, temporary: true })
    }

    async fn present(&self, path: &str) -> bool {
        match crate::media::content_uri(path) {
            Some(uri) => crate::media::android::info(&self.app, uri).await.map(|f| f.exists).unwrap_or(false),
            None => false,
        }
    }

    fn temp_dir(&self) -> std::path::PathBuf {
        self.temp.clone()
    }

    async fn keep(&self, tmp: &std::path::Path, name: &str) -> Result<String, String> {
        let name = blobs::safe_name(name);
        let uri = crate::media::android::save_file(&self.app, tmp, &name).await.map_err(|e| e.to_string())?;
        Ok(crate::media::with_name(&uri, &name))
    }
}

/// The address to use on this device for a stored path: the path itself when
/// the file is here, else the copy that came from another device.
pub fn resolve(app: &AppHandle, path: &str) -> String {
    if !path.starts_with("content://") && std::path::Path::new(path).exists() {
        return path.to_string();
    }
    // A phone address: the copy only exists if the file was not on this phone.
    let db = app.state::<Arc<Database>>().inner().clone();
    db.with(|c| blobs::local_copy(c, path)).ok().flatten().unwrap_or_else(|| path.to_string())
}

fn due(db: &Database, state: &SyncState) -> bool {
    if state.kick.swap(false, Ordering::SeqCst) {
        return true;
    }
    let t = now();
    if state.retry_at.load(Ordering::SeqCst) > t {
        return false;
    }
    let last_ok: i64 = meta(db, "sync.last_ok").and_then(|v| v.parse().ok()).unwrap_or(0);
    if t - last_ok >= PULL_EVERY_MS {
        return true;
    }
    let pending: Option<(i64, i64)> = db
        .with(|c| {
            Ok(c.query_row(
                "SELECT MIN(created_at), MAX(created_at) FROM sync_changes WHERE synced_at IS NULL",
                [],
                |r| Ok(r.get::<_, Option<i64>>(0)?.zip(r.get::<_, Option<i64>>(1)?)),
            )?)
        })
        .ok()
        .flatten();
    pending.is_some_and(|(oldest, newest)| t - newest >= QUIET_MS || t - oldest >= AT_MOST_MS)
}

/// Started once with the app.
pub fn start(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(TICK).await;
            let db = app.state::<Arc<Database>>().inner().clone();
            let state = app.state::<Arc<SyncState>>().inner().clone();
            if !enabled(&db) || google::client_id().is_none() {
                state.kick.store(false, Ordering::SeqCst);
                continue;
            }
            if due(&db, &state) {
                let _ = round(&app).await;
            }
        }
    });
}
