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
    use tauri::Manager;
    let mut dirs = Vec::new();
    // The public Download folder: Android 11 and later let an app create its
    // own files there. Older versions fall back to the app's folder below.
    #[cfg(target_os = "android")]
    dirs.push(PathBuf::from(std::env::var("EXTERNAL_STORAGE").unwrap_or_else(|_| "/storage/emulated/0".into())).join("Download"));
    if let Ok(d) = app.path().download_dir() {
        dirs.push(d);
    }
    let mut last = AppError::Invalid("pasta Downloads indisponível".into());
    for base in dirs {
        let dir = base.join("IMUNIXX");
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

/// `dir/name`, or `dir/name (2)`… when taken. The name loses any folder part.
fn free_export_path(dir: &std::path::Path, file_name: &str) -> AppResult<PathBuf> {
    let name: String = std::path::Path::new(file_name)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    let path = std::path::Path::new(&name);
    let ext = path.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase);
    if !matches!(ext.as_deref(), Some("json") | Some("csv")) {
        return Err(AppError::Forbidden("exportações só podem ser salvas como .json ou .csv".into()));
    }
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("imunixx");
    let ext = ext.unwrap();
    let mut candidate = dir.join(format!("{stem}.{ext}"));
    let mut n = 2;
    while candidate.exists() {
        candidate = dir.join(format!("{stem} ({n}).{ext}"));
        n += 1;
    }
    Ok(candidate)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileInfo {
    pub exists: bool,
    pub is_file: bool,
    pub size_bytes: u64,
    pub modified_at: Option<i64>,
}

/// Metadata of a file the user linked to a content item. The app stores only
/// the path (never a copy), so it checks that the file is still there.
#[tauri::command]
pub fn file_info(path: String) -> FileInfo {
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
        },
        Err(_) => FileInfo { exists: false, is_file: false, size_bytes: 0, modified_at: None },
    }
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
}
