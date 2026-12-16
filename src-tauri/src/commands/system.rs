use std::path::PathBuf;
use std::sync::Arc;

use serde::Serialize;
use tauri::State;

use crate::database::{Database, DbStatus};
use crate::error::{AppError, AppResult};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppStatus {
    pub app_version: String,
    pub sqlite_version: String,
    pub os: String,
    pub database: DbStatus,
}

#[tauri::command]
pub fn app_status(app: tauri::AppHandle, db: State<'_, Arc<Database>>) -> AppStatus {
    AppStatus {
        app_version: app.package_info().version.to_string(),
        sqlite_version: rusqlite::version().to_string(),
        os: std::env::consts::OS.to_string(),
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
