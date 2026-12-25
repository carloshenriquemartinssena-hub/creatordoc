//! The bridge to MediaPlugin.kt: the Android file picker with lasting read
//! permission, file facts and images read through the content resolver,
//! opening and sharing a file with other apps, and saving to the gallery.

use std::sync::Arc;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
use tauri::{AppHandle, Manager, Runtime, Wry};

use crate::error::{AppError, AppResult};

struct Media<R: Runtime>(Arc<PluginHandle<R>>);

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("imunixx-media")
        .setup(|app, api| {
            let handle = api.register_android_plugin("app.imunixx.android", "MediaPlugin")?;
            app.manage(Media(Arc::new(handle)));
            Ok(())
        })
        .build()
}

async fn run<T: DeserializeOwned + Send + 'static, A: Serialize + Send + 'static>(app: &AppHandle, command: &'static str, args: A) -> AppResult<T> {
    let handle = app
        .try_state::<Media<Wry>>()
        .ok_or_else(|| AppError::Other("Os arquivos do celular não estão disponíveis neste aparelho.".into()))?
        .0
        .clone();
    tauri::async_runtime::spawn_blocking(move || handle.run_mobile_plugin::<T>(command, args))
        .await
        .map_err(|e| AppError::Other(e.to_string()))?
        .map_err(|e| {
            let m = e.to_string();
            log::warn!("media plugin {command} failed: {m}");
            AppError::Other(friendly(&m))
        })
}

fn friendly(m: &str) -> String {
    if m.contains("unknown_sources") {
        "Permita que o IMUNIXX instale atualizações (a tela de permissão do Android abriu) e toque em Atualizar de novo. Se ela não abriu: Configurações do Android → Apps → IMUNIXX → Instalar apps desconhecidos.".into()
    } else if m.contains("tiktok_missing") {
        "O app do TikTok não está instalado neste celular.".into()
    } else if m.contains("no_app") {
        "Nenhum app deste celular abre esse arquivo.".into()
    } else if m.contains("too_large") {
        "A imagem passa de 25 MB.".into()
    } else if m.contains("not_found") || m.contains("permission") {
        "O arquivo não foi encontrado. Ele pode ter sido apagado ou movido; escolha de novo.".into()
    } else {
        "O Android não deixou concluir. Tente de novo.".into()
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PickArgs {
    kind: String,
    multiple: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Picked {
    pub uri: String,
    #[serde(default)]
    pub name: String,
}

#[derive(Deserialize)]
struct PickAnswer {
    #[serde(default)]
    files: Vec<Picked>,
}

/// Files chosen in the Android picker, each with a lasting read permission.
pub async fn pick(app: &AppHandle, kind: &str, multiple: bool) -> AppResult<Vec<Picked>> {
    let answer: PickAnswer = run(app, "pick", PickArgs { kind: kind.into(), multiple }).await?;
    Ok(answer.files)
}

#[derive(Serialize)]
struct UriArgs {
    uri: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Facts {
    pub exists: bool,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub size: i64,
    #[serde(default)]
    pub modified: i64,
}

pub async fn info(app: &AppHandle, uri: &str) -> AppResult<Facts> {
    run(app, "info", UriArgs { uri: uri.into() }).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DataUrl {
    data_url: String,
}

pub async fn read_image(app: &AppHandle, uri: &str) -> AppResult<String> {
    Ok(run::<DataUrl, _>(app, "readImage", UriArgs { uri: uri.into() }).await?.data_url)
}

#[derive(Deserialize)]
struct Done {}

/// Opens the file in the app the person picks (gallery, video player…).
pub async fn open(app: &AppHandle, uri: &str) -> AppResult<()> {
    run::<Done, _>(app, "open", UriArgs { uri: uri.into() }).await.map(|_| ())
}

#[derive(Serialize)]
struct ShareArgs {
    uri: String,
    target: String,
}

/// Hands the file to another app: the TikTok app ("tiktok") or the share sheet ("any").
pub async fn share(app: &AppHandle, uri: &str, target: &str) -> AppResult<()> {
    run::<Done, _>(app, "share", ShareArgs { uri: uri.into(), target: target.into() }).await.map(|_| ())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SaveArgs {
    path: String,
    name: String,
}

/// Copies a PNG written by the core into the gallery (Pictures/IMUNIXX).
/// Errors with "unsupported" before Android 10, where the caller falls back to Downloads.
pub async fn save_image(app: &AppHandle, path: &std::path::Path, name: &str) -> AppResult<()> {
    run::<Done, _>(app, "saveImage", SaveArgs { path: path.to_string_lossy().into_owned(), name: name.into() })
        .await
        .map(|_| ())
}

#[derive(Serialize)]
struct InstallArgs {
    path: String,
}

/// Opens Android's installer on an APK in the app's cache.
pub async fn install_apk(app: &AppHandle, path: &std::path::Path) -> AppResult<()> {
    run::<Done, _>(app, "installApk", InstallArgs { path: path.to_string_lossy().into_owned() }).await.map(|_| ())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CopyArgs {
    uri: String,
    max: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Copied {
    pub path: String,
    #[serde(default)]
    pub size: i64,
}

/// Copies a phone file into the app's cache (to send it to the person's Drive),
/// off the main thread. Refused above `max` bytes.
pub async fn copy_to_cache(app: &AppHandle, uri: &str, max: u64) -> AppResult<Copied> {
    run(app, "copyToCache", CopyArgs { uri: uri.into(), max: max as i64 }).await
}

#[derive(Deserialize)]
pub struct Saved {
    pub uri: String,
}

/// Keeps a file the core downloaded in Download/IMUNIXX (MediaStore) and
/// returns its content address. Android 10 or newer.
pub async fn save_file(app: &AppHandle, path: &std::path::Path, name: &str) -> AppResult<String> {
    Ok(run::<Saved, _>(app, "saveFile", SaveArgs { path: path.to_string_lossy().into_owned(), name: name.into() }).await?.uri)
}

#[derive(Serialize)]
struct NoArgs {}

#[derive(Deserialize)]
pub struct Network {
    #[serde(default)]
    pub connected: bool,
    #[serde(default = "yes")]
    pub metered: bool,
}

fn yes() -> bool {
    true
}

/// Whether the phone is on a network that does not count data (Wi-Fi).
pub async fn network(app: &AppHandle) -> AppResult<Network> {
    run(app, "network", NoArgs {}).await
}
