//! The TikTok connection while the app runs: the login in the browser (TikTok
//! returns to the site's callback page, which hands the code to a listener on
//! this computer, checked by a random `state`), the
//! tokens in the OS vault (Windows Credential Manager) and the upload of a
//! draft, with progress events for the screen. Computer only: on the phone the
//! video goes to the TikTok app through the share sheet (src/media).

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use super::{Api, DraftState, Session, TikTokError};

/// Refresh this long before the access token (valid for a day) expires.
const REFRESH_MARGIN_MS: i64 = 5 * 60_000;
/// How long to wait for TikTok to finish processing before telling the person it is on its way.
const STATUS_TRIES: u32 = 40;
const STATUS_EVERY: std::time::Duration = std::time::Duration::from_secs(3);

fn now() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

#[derive(Default)]
pub struct TikTokState {
    pending_connect: Mutex<Option<Arc<AtomicBool>>>,
    /// One upload at a time.
    busy: tokio::sync::Mutex<()>,
    /// Token refreshes never overlap (TikTok replaces the refresh token on each).
    refreshing: tokio::sync::Mutex<()>,
    /// The profile photo as a data URL, by its TikTok address: the screen shows
    /// it without loading anything from outside the app.
    avatar: Mutex<Option<(String, String)>>,
}

// ─── Tokens in the OS vault (computer only) ─────────────────────────────────

#[cfg(desktop)]
mod vault {
    const ACCOUNT: &str = "tiktok";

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

#[cfg(mobile)]
mod vault {
    pub fn get() -> Result<Option<String>, String> {
        Ok(None)
    }
    pub fn set(_: &str) -> Result<(), String> {
        Err(super::PHONE.into())
    }
    pub fn delete() -> Result<(), String> {
        Ok(())
    }
}

#[cfg(mobile)]
const PHONE: &str = "No celular, o vídeo vai para o app do TikTok pelo compartilhamento do Android; não é preciso conectar.";

fn load() -> Result<Option<Session>, TikTokError> {
    let raw = vault::get().map_err(TikTokError::Other)?;
    Ok(raw.and_then(|r| serde_json::from_str(&r).ok()))
}

fn save(s: &Session) -> Result<(), TikTokError> {
    let raw = serde_json::to_string(s).map_err(|e| TikTokError::Other(e.to_string()))?;
    vault::set(&raw).map_err(TikTokError::Other)
}

/// A session whose access token is good for a while; refreshed (and the new
/// pair stored) when it is about to expire. A refused refresh forgets the login.
async fn fresh(api: &Api, state: &TikTokState) -> Result<Session, TikTokError> {
    let _guard = state.refreshing.lock().await;
    let session = load()?.ok_or_else(|| TikTokError::Auth("Conecte sua conta do TikTok em Configurações → TikTok.".into()))?;
    if session.expires_at - REFRESH_MARGIN_MS > now() {
        return Ok(session);
    }
    match api.refresh(&session, now()).await {
        Ok(s) => {
            save(&s)?;
            Ok(s)
        }
        Err(TikTokError::Auth(m)) => {
            let _ = vault::delete();
            Err(TikTokError::Auth(m))
        }
        Err(e) => Err(e),
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusView {
    /// This build has the IMUNIXX app on TikTok configured.
    pub available: bool,
    pub connected: bool,
    pub display_name: String,
    /// The profile photo as a data URL (empty when TikTok gave none).
    pub avatar: String,
    /// The account allowed sending videos to its inbox.
    pub can_upload: bool,
    /// The build uses the sandbox of the IMUNIXX app on TikTok (while TikTok
    /// reviews it): only the test accounts registered there can connect.
    pub sandbox: bool,
}

/// What the vault holds, with the profile refreshed from TikTok when it answers.
pub async fn status(app: &AppHandle) -> Result<StatusView, TikTokError> {
    let mut view = StatusView {
        available: super::available() && cfg!(desktop),
        connected: false,
        display_name: String::new(),
        avatar: String::new(),
        can_upload: false,
        sandbox: super::sandbox(),
    };
    if !view.available {
        return Ok(view);
    }
    let Some(stored) = load()? else { return Ok(view) };
    let state = app.state::<Arc<TikTokState>>().inner().clone();
    let api = Api::new()?;
    let session = match fresh(&api, &state).await {
        Ok(s) => s,
        Err(TikTokError::Auth(_)) => return Ok(view),
        // Offline: what the vault says is still the account.
        Err(_) => stored,
    };
    let mut session = session;
    // The photo's address from TikTok expires after a while, so it is asked again.
    if let Ok(user) = api.user_info(&session.access_token).await {
        if user.display_name != session.display_name || user.avatar_url != session.avatar_url {
            session.display_name = user.display_name;
            session.avatar_url = user.avatar_url;
            let _ = save(&session);
        }
    }
    view.connected = true;
    view.can_upload = session.can_upload();
    view.avatar = avatar(&api, &state, &session.avatar_url).await;
    view.display_name = session.display_name;
    Ok(view)
}

/// The photo at TikTok's address, read once by the core (only TikTok's image hosts, up to 2 MB).
async fn avatar(api: &Api, state: &TikTokState, url: &str) -> String {
    if let Some((u, data)) = state.avatar.lock().unwrap().as_ref() {
        if u == url {
            return data.clone();
        }
    }
    if !super::is_tiktok_image(url) {
        return String::new();
    }
    let Ok(res) = api.http.get(url).timeout(std::time::Duration::from_secs(10)).send().await else { return String::new() };
    let mime = res
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .filter(|m| m.starts_with("image/"))
        .unwrap_or("image/jpeg")
        .to_string();
    let Ok(bytes) = res.bytes().await else { return String::new() };
    if bytes.is_empty() || bytes.len() > 2_000_000 {
        return String::new();
    }
    use base64::Engine;
    let data = format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(&bytes));
    *state.avatar.lock().unwrap() = Some((url.to_string(), data.clone()));
    data
}

/// The login in the browser. Returns the connected account's name.
pub async fn connect(app: &AppHandle) -> Result<String, TikTokError> {
    if !super::available() {
        return Err(TikTokError::Other("Esta versão do IMUNIXX ainda não tem a conexão com o TikTok configurada.".into()));
    }
    #[cfg(mobile)]
    {
        let _ = app;
        Err(TikTokError::Other(PHONE.into()))
    }
    #[cfg(desktop)]
    {
        use crate::ai::oauth::{self, Callback};
        use tauri_plugin_opener::OpenerExt;
        let state = app.state::<Arc<TikTokState>>().inner().clone();
        let cancel = Arc::new(AtomicBool::new(false));
        let earlier = state.pending_connect.lock().unwrap().replace(cancel.clone());
        if let Some(prev) = earlier {
            prev.store(true, Ordering::SeqCst);
            // The earlier login holds the port until it notices.
            tokio::time::sleep(std::time::Duration::from_millis(700)).await;
        }
        let verifier = oauth::random_token(48).map_err(TikTokError::Other)?;
        let st = oauth::random_token(16).map_err(TikTokError::Other)?;
        let callback = Callback::bind_fixed(super::REDIRECT_PORT, super::REDIRECT_PATH, &st)
            .await
            .map_err(TikTokError::Other)?;
        let redirect = super::redirect_uri();
        let url = super::auth_url(super::client_key().unwrap_or_default(), &redirect, &super::challenge_hex(&verifier), &st);
        app.opener()
            .open_url(url, None::<&str>)
            .map_err(|e| TikTokError::Other(format!("não foi possível abrir o navegador: {e}")))?;
        let code = callback.code(oauth::WAIT, cancel.clone()).await;
        {
            let mut p = state.pending_connect.lock().unwrap();
            if p.as_ref().is_some_and(|c| Arc::ptr_eq(c, &cancel)) {
                *p = None;
            }
        }
        let code = code.map_err(TikTokError::Other)?;
        let api = Api::new()?;
        let mut session = api.exchange(&code, &verifier, &redirect, now()).await?;
        if let Ok(user) = api.user_info(&session.access_token).await {
            session.display_name = user.display_name;
            session.avatar_url = user.avatar_url;
        }
        save(&session)?;
        log::info!("tiktok connected");
        Ok(if session.display_name.is_empty() { "sua conta".into() } else { session.display_name })
    }
}

pub fn cancel_connect(app: &AppHandle) {
    let state = app.state::<Arc<TikTokState>>();
    let pending = state.pending_connect.lock().unwrap().take();
    if let Some(c) = pending {
        c.store(true, Ordering::SeqCst);
    }
}

pub async fn disconnect(_app: &AppHandle) -> Result<(), TikTokError> {
    if let Ok(Some(s)) = load() {
        if let Ok(api) = Api::new() {
            api.revoke(&s.access_token).await;
        }
    }
    vault::delete().map_err(TikTokError::Other)?;
    log::info!("tiktok disconnected");
    Ok(())
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Progress {
    sent: u64,
    total: u64,
    /// "sending" while the pieces go, "processing" while TikTok works on it.
    stage: &'static str,
}

/// Sends the video at `path` to the account's TikTok inbox and waits a while
/// for TikTok to process it. Progress goes out as `tiktok:upload` events.
pub async fn upload(app: &AppHandle, path: &str) -> Result<DraftState, TikTokError> {
    if crate::media::content_uri(path).is_some() {
        return Err(TikTokError::Other("Esse vídeo está no celular. Envie pelo IMUNIXX do celular.".into()));
    }
    let state = app.state::<Arc<TikTokState>>().inner().clone();
    let api = Api::new()?;
    let session = fresh(&api, &state).await?;
    if !session.can_upload() {
        return Err(TikTokError::Auth(
            "A conta não autorizou o envio de vídeos. Conecte de novo e deixe a permissão de enviar vídeos marcada.".into(),
        ));
    }
    let _one = state
        .busy
        .try_lock()
        .map_err(|_| TikTokError::Other("Já há um vídeo indo para o TikTok. Espere ele terminar.".into()))?;
    let emitter = app.clone();
    let publish_id = api
        .upload_draft(&session.access_token, std::path::Path::new(path), move |sent, total| {
            let _ = emitter.emit("tiktok:upload", Progress { sent, total, stage: "sending" });
        })
        .await?;
    log::info!("tiktok draft uploaded");
    let _ = app.emit("tiktok:upload", Progress { sent: 1, total: 1, stage: "processing" });
    for _ in 0..STATUS_TRIES {
        match api.draft_state(&session.access_token, &publish_id).await? {
            DraftState::Processing => tokio::time::sleep(STATUS_EVERY).await,
            done => return Ok(done),
        }
    }
    Ok(DraftState::Processing)
}
