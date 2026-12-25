use std::path::PathBuf;
use std::sync::Arc;

use serde::Serialize;
use tauri::State;

use crate::database::{Database, DbStatus};
use crate::distribution::Distribution;
use crate::legacy::Imported;
use crate::error::{AppError, AppResult};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppStatus {
    pub app_version: String,
    pub sqlite_version: String,
    pub os: String,
    /// "store" when installed by the Microsoft Store, which then delivers updates.
    pub distribution: &'static str,
    /// True on the first start after the rename, when the CreatorDoc data was copied.
    pub legacy_data_imported: bool,
    pub database: DbStatus,
}

#[tauri::command]
pub fn app_status(
    app: tauri::AppHandle,
    db: State<'_, Arc<Database>>,
    distribution: State<'_, Distribution>,
    imported: State<'_, Imported>,
) -> AppStatus {
    AppStatus {
        app_version: app.package_info().version.to_string(),
        sqlite_version: rusqlite::version().to_string(),
        os: std::env::consts::OS.to_string(),
        distribution: distribution.as_str(),
        legacy_data_imported: imported.0,
        database: db.status(),
    }
}

/// Writes an export chosen through the native save dialog. Only text export
/// formats are accepted, and existing non-export files are never overwritten.
#[tauri::command]
pub fn export_write_file(path: String, contents: String) -> AppResult<()> {
    let path = PathBuf::from(path);
    let ext = path.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase);
    if !matches!(ext.as_deref(), Some("json") | Some("csv")) {
        return Err(AppError::Forbidden("exportações só podem ser salvas como .json ou .csv".into()));
    }
    std::fs::write(&path, contents)?;
    Ok(())
}

/// Phones have no save dialog that hands back a path the core can write, so an
/// export goes to `Download/IMUNIXX/` and the path is shown to the user. Only
/// .json and .csv; an existing file is never overwritten (a number is added).
#[tauri::command]
pub fn export_to_downloads(app: tauri::AppHandle, file_name: String, contents: String) -> AppResult<String> {
    let mut last = AppError::Invalid("pasta Downloads indisponível".into());
    for dir in downloads_bases(&app) {
        let path = free_export_path(&dir, &file_name)?;
        match std::fs::create_dir_all(&dir).and_then(|_| std::fs::write(&path, &contents)) {
            Ok(()) => return Ok(path.to_string_lossy().into_owned()),
            Err(e) => {
                log::warn!("export not written to {}: {e}", dir.display());
                last = e.into();
            }
        }
    }
    Err(last)
}

/// A file or folder name with no folder part and no character Windows refuses.
fn clean_name(name: &str) -> String {
    let base = std::path::Path::new(name).file_name().and_then(|n| n.to_str()).unwrap_or("");
    let cleaned: String = base
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    cleaned.trim().trim_matches('.').trim().to_string()
}

/// `dir/name`, or `dir/name (2)`… when taken. The name loses any folder part.
fn free_export_path(dir: &std::path::Path, file_name: &str) -> AppResult<PathBuf> {
    free_path(dir, file_name, &["json", "csv"])
}

fn free_path(dir: &std::path::Path, file_name: &str, allowed: &[&str]) -> AppResult<PathBuf> {
    let name = clean_name(file_name);
    let path = std::path::Path::new(&name);
    let ext = path.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase);
    let Some(ext) = ext.filter(|e| allowed.contains(&e.as_str())) else {
        return Err(AppError::Forbidden(format!("exportações só podem ser salvas como .{}", allowed.join(" ou ."))));
    };
    let stem = path.file_stem().and_then(|s| s.to_str()).filter(|s| !s.is_empty()).unwrap_or("imunixx");
    let mut candidate = dir.join(format!("{stem}.{ext}"));
    let mut n = 2;
    while candidate.exists() {
        candidate = dir.join(format!("{stem} ({n}).{ext}"));
        n += 1;
    }
    Ok(candidate)
}

/// `parent/name`, or `parent/name (2)`… when a folder with that name exists.
fn free_folder(parent: &std::path::Path, name: &str) -> PathBuf {
    let name = match clean_name(name) {
        n if n.is_empty() => "IMUNIXX".to_string(),
        n => n.chars().take(80).collect(),
    };
    let mut candidate = parent.join(&name);
    let mut n = 2;
    while candidate.exists() {
        candidate = parent.join(format!("{name} ({n})"));
        n += 1;
    }
    candidate
}

const IMAGE_MAX_BYTES: u64 = 25 * 1024 * 1024;

/// An image of the person's own (a carousel slide, a cover), read where it is:
/// the app keeps only the path (or, on the phone, the content address), never
/// a copy. Images only, up to 25 MB.
#[tauri::command]
pub async fn read_image_data_url(app: tauri::AppHandle, path: String) -> AppResult<String> {
    let path = crate::sync::service::resolve(&app, &path);
    if let Some(uri) = crate::media::content_uri(&path) {
        #[cfg(mobile)]
        return crate::media::android::read_image(&app, uri).await;
        #[cfg(not(mobile))]
        {
            let _ = (app, uri);
            return Err(AppError::Forbidden("esse arquivo está em um celular".into()));
        }
    }
    let _ = app;
    read_local_image(&path)
}

fn read_local_image(path: &str) -> AppResult<String> {
    use base64::Engine;
    let path = PathBuf::from(path);
    let mime = path
        .file_name()
        .and_then(|n| n.to_str())
        .and_then(crate::media::image_mime)
        .ok_or_else(|| AppError::Forbidden("use uma imagem PNG, JPG, WEBP ou GIF".into()))?;
    let size = std::fs::metadata(&path)?.len();
    if size > IMAGE_MAX_BYTES {
        return Err(AppError::Invalid("a imagem passa de 25 MB".into()));
    }
    let bytes = std::fs::read(&path)?;
    Ok(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

#[derive(serde::Deserialize)]
pub struct ExportImage {
    name: String,
    /// The PNG, base64.
    data: String,
}

/// The PNGs of a carousel: in a new folder inside `dir` on the computer (chosen
/// by the person, never over an existing one); in the gallery's IMUNIXX album on
/// a phone, or Download/IMUNIXX/ where the gallery refuses. Returns where they went.
#[tauri::command]
pub async fn export_images(app: tauri::AppHandle, dir: Option<String>, folder: String, files: Vec<ExportImage>) -> AppResult<String> {
    use base64::Engine;
    if files.is_empty() || files.len() > 40 {
        return Err(AppError::Invalid("nada para exportar".into()));
    }
    let decoded = files
        .iter()
        .map(|f| {
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(f.data.as_bytes())
                .map_err(|_| AppError::Invalid("imagem inválida".into()))?;
            if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
                return Err(AppError::Invalid("só imagens PNG".into()));
            }
            Ok((f.name.as_str(), bytes))
        })
        .collect::<AppResult<Vec<_>>>()?;
    #[cfg(mobile)]
    if dir.is_none() {
        match to_gallery(&app, &decoded).await {
            Ok(()) => return Ok(GALLERY.into()),
            Err(e) => log::warn!("images not saved to the gallery, trying Downloads: {e}"),
        }
    }
    let bases: Vec<PathBuf> = match dir {
        Some(d) => vec![PathBuf::from(d)],
        None => downloads_bases(&app),
    };
    let mut last = AppError::Invalid("pasta para exportar indisponível".into());
    for base in bases {
        let target = free_folder(&base, &folder);
        let written = std::fs::create_dir_all(&target).map_err(AppError::from).and_then(|_| {
            for (name, bytes) in &decoded {
                let path = free_path(&target, name, &["png"])?;
                std::fs::write(path, bytes)?;
            }
            Ok(())
        });
        match written {
            Ok(()) => return Ok(target.to_string_lossy().into_owned()),
            Err(e) => {
                log::warn!("images not written to {}: {e}", target.display());
                last = e;
            }
        }
    }
    Err(last)
}

/// Where the phone keeps the images the app makes, as the person sees it.
#[cfg(mobile)]
const GALLERY: &str = "Galeria › álbum IMUNIXX";

/// The slides into the phone's gallery (Pictures/IMUNIXX); their names already
/// carry the carousel's. MediaStore never overwrites: a repeated name gets a number.
#[cfg(mobile)]
async fn to_gallery(app: &tauri::AppHandle, files: &[(&str, Vec<u8>)]) -> AppResult<()> {
    use tauri::Manager;
    let tmp = app.path().app_cache_dir().map_err(|e| AppError::Other(e.to_string()))?.join("galeria");
    std::fs::create_dir_all(&tmp)?;
    let mut result = Ok(());
    for (i, (name, bytes)) in files.iter().enumerate() {
        let file = tmp.join(format!("{i}.png"));
        std::fs::write(&file, bytes)?;
        let base: String = std::path::Path::new(name)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("slide")
            .chars()
            .filter(|c| !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') && !c.is_control())
            .take(100)
            .collect();
        result = crate::media::android::save_image(app, &file, &format!("{}.png", base.trim())).await;
        let _ = std::fs::remove_file(&file);
        if result.is_err() {
            break;
        }
    }
    result
}

/// Where a phone export goes: the public Download/IMUNIXX first (Android 11 and
/// later let an app create its own files there), then the app's own folder.
fn downloads_bases(app: &tauri::AppHandle) -> Vec<PathBuf> {
    use tauri::Manager;
    let mut dirs = Vec::new();
    #[cfg(target_os = "android")]
    dirs.push(PathBuf::from(std::env::var("EXTERNAL_STORAGE").unwrap_or_else(|_| "/storage/emulated/0".into())).join("Download"));
    if let Ok(d) = app.path().download_dir() {
        dirs.push(d);
    }
    dirs.into_iter().map(|d| d.join("IMUNIXX")).collect()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileInfo {
    pub exists: bool,
    pub is_file: bool,
    pub size_bytes: u64,
    pub modified_at: Option<i64>,
    /// The file's own name, when the path does not say it (a phone's content address).
    pub name: Option<String>,
}

const MISSING: FileInfo = FileInfo { exists: false, is_file: false, size_bytes: 0, modified_at: None, name: None };

/// Metadata of a file the user linked to a content item. The app stores only
/// the path (never a copy), so it checks that the file is still there.
#[tauri::command]
pub async fn file_info(app: tauri::AppHandle, path: String) -> FileInfo {
    let path = crate::sync::service::resolve(&app, &path);
    if let Some(uri) = crate::media::content_uri(&path) {
        #[cfg(mobile)]
        return match crate::media::android::info(&app, uri).await {
            Ok(f) if f.exists => FileInfo {
                exists: true,
                is_file: true,
                size_bytes: f.size.max(0) as u64,
                modified_at: (f.modified > 0).then_some(f.modified),
                name: (!f.name.is_empty()).then_some(f.name),
            },
            _ => MISSING,
        };
        #[cfg(not(mobile))]
        {
            let _ = (app, uri);
            return MISSING;
        }
    }
    let _ = app;
    match std::fs::metadata(&path) {
        Ok(m) => FileInfo {
            exists: true,
            is_file: m.is_file(),
            size_bytes: m.len(),
            modified_at: m
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as i64),
            name: None,
        },
        Err(_) => MISSING,
    }
}

/// Files chosen in the phone's picker, stored as content addresses with their
/// names (src/media). The computer uses the dialog plugin instead.
#[tauri::command]
pub async fn media_pick(app: tauri::AppHandle, kind: String, multiple: bool) -> AppResult<Vec<String>> {
    #[cfg(mobile)]
    {
        let kind = match kind.as_str() {
            "image" | "video" => kind.as_str(),
            _ => "any",
        };
        let picked = crate::media::android::pick(&app, kind, multiple).await?;
        Ok(picked.into_iter().map(|p| crate::media::with_name(&p.uri, &p.name)).collect())
    }
    #[cfg(not(mobile))]
    {
        let _ = (app, kind, multiple);
        Err(AppError::Forbidden("só no celular".into()))
    }
}

/// Opens a phone file in the app the person chooses (the phone's "show in folder").
#[tauri::command]
pub async fn media_open(app: tauri::AppHandle, path: String) -> AppResult<()> {
    let path = crate::sync::service::resolve(&app, &path);
    let uri = crate::media::content_uri(&path).ok_or_else(|| AppError::Invalid("não é um arquivo do celular".into()))?;
    #[cfg(mobile)]
    return crate::media::android::open(&app, uri).await;
    #[cfg(not(mobile))]
    {
        let _ = (app, uri);
        Err(AppError::Forbidden("só no celular".into()))
    }
}

/// Hands a phone file to another app: `tiktok` (the TikTok app) or `any` (the share sheet).
#[tauri::command]
pub async fn media_share(app: tauri::AppHandle, path: String, target: String) -> AppResult<()> {
    let path = crate::sync::service::resolve(&app, &path);
    let uri = crate::media::content_uri(&path).ok_or_else(|| AppError::Invalid("escolha o arquivo de novo neste celular".into()))?;
    let target = if target == "tiktok" { "tiktok" } else { "any" };
    #[cfg(mobile)]
    return crate::media::android::share(&app, uri, target).await;
    #[cfg(not(mobile))]
    {
        let _ = (app, uri, target);
        Err(AppError::Forbidden("só no celular".into()))
    }
}

/// Only web and e-mail links leave the app for the system's browser or mail app.
pub fn is_openable_link(url: &str) -> bool {
    let u = url.trim();
    let lower = u.to_ascii_lowercase();
    let rest = ["https://", "http://", "mailto:"].iter().find_map(|p| lower.strip_prefix(p));
    matches!(rest, Some(r) if !r.is_empty()) && !u.chars().any(|c| c.is_control() || c == ' ')
}

/// Opens a link in the person's browser (or mail app). The core opens it itself,
/// so a link never depends on the opener plugin's URL scope in the frontend.
#[tauri::command]
pub fn open_link(app: tauri::AppHandle, url: String) -> AppResult<()> {
    use tauri_plugin_opener::OpenerExt;
    if !is_openable_link(&url) {
        return Err(AppError::Invalid("só links da web (https) abrem no navegador".into()));
    }
    app.opener()
        .open_url(url.trim(), None::<&str>)
        .map_err(|e| AppError::Other(format!("o sistema não abriu o link: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn export_names_never_overwrite_or_escape() {
        let dir = tempfile::tempdir().unwrap();
        let first = free_export_path(dir.path(), "imunixx-ideias.csv").unwrap();
        assert_eq!(first, dir.path().join("imunixx-ideias.csv"));
        std::fs::write(&first, "x").unwrap();
        assert_eq!(free_export_path(dir.path(), "imunixx-ideias.csv").unwrap(), dir.path().join("imunixx-ideias (2).csv"));
        assert_eq!(free_export_path(dir.path(), "../../etc/x.json").unwrap(), dir.path().join("x.json"));
        assert!(free_export_path(dir.path(), "x.exe").is_err());
        assert!(free_export_path(dir.path(), "").is_err());
    }

    #[test]
    fn image_exports_go_to_a_new_folder_of_pngs() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("Dicas")).unwrap();
        assert_eq!(free_folder(dir.path(), "Dicas"), dir.path().join("Dicas (2)"));
        assert_eq!(free_folder(dir.path(), "../x:y"), dir.path().join("xy"));
        assert_eq!(free_folder(dir.path(), ".."), dir.path().join("IMUNIXX"));
        assert_eq!(free_path(dir.path(), "slide-01.png", &["png"]).unwrap(), dir.path().join("slide-01.png"));
        assert!(free_path(dir.path(), "slide-01.svg", &["png"]).is_err());
    }

    #[test]
    fn slide_images_are_read_only_when_they_are_images() {
        let dir = tempfile::tempdir().unwrap();
        let png = dir.path().join("a.png");
        std::fs::write(&png, b"\x89PNG\r\n\x1a\nrest").unwrap();
        let url = read_local_image(&png.to_string_lossy()).unwrap();
        assert!(url.starts_with("data:image/png;base64,iVBORw0KGg"));
        let txt = dir.path().join("a.txt");
        std::fs::write(&txt, b"x").unwrap();
        assert!(read_local_image(&txt.to_string_lossy()).is_err());
    }

    #[test]
    fn openable_links() {
        assert!(is_openable_link("https://www.youtube.com/watch?v=3HYHM9y3Fdc"));
        assert!(is_openable_link("https://www.tiktok.com/@a/video/1"));
        assert!(is_openable_link("mailto:a@b.c"));
        assert!(!is_openable_link("https://"));
        assert!(!is_openable_link("file:///C:/Windows"));
        assert!(!is_openable_link("javascript:alert(1)"));
        assert!(!is_openable_link("https://a.com/x y"));
    }
}
