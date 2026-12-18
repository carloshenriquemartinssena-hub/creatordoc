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
