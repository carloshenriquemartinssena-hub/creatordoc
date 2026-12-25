//! Sync between devices through the user's Google Drive (docs/adr/0016).

use std::sync::Arc;

use tauri::{AppHandle, Emitter, State};

use crate::database::Database;
use crate::error::{AppError, AppResult};
use crate::sync::engine::{self, DiffView, Schema};
use crate::sync::remote::SyncError;
use crate::sync::run::Report;
use crate::sync::service::{self, StatusView};

fn err(e: SyncError) -> AppError {
    AppError::Other(e.message().to_string())
}

#[tauri::command]
pub fn sync_status(app: AppHandle) -> StatusView {
    service::status(&app)
}

/// Returns the e-mail of the connected Google account.
#[tauri::command]
pub async fn sync_connect(app: AppHandle) -> AppResult<String> {
    service::connect(&app).await.map_err(err)
}

#[tauri::command]
pub fn sync_cancel_connect(app: AppHandle) {
    service::cancel_connect(&app)
}

#[tauri::command]
pub async fn sync_disconnect(app: AppHandle) -> AppResult<()> {
    service::disconnect(&app).await.map_err(err)
}

/// One round now ("Sincronizar agora"). None when one was already running.
#[tauri::command]
pub async fn sync_now(app: AppHandle) -> AppResult<Option<Report>> {
    service::round(&app).await.map_err(err)
}

/// Asks the background loop to sync soon (the window came back to the front).
#[tauri::command]
pub fn sync_kick(app: AppHandle) {
    service::kick(&app)
}

fn now() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// Fields both devices filled with different values (Configurações → Sincronização).
#[tauri::command]
pub fn sync_differences(db: State<'_, Arc<Database>>) -> AppResult<Vec<DiffView>> {
    db.with(|c| {
        let schema = Schema::load(c)?;
        engine::list_diffs(c, &schema, now())
    })
}

/// Uses the other device's value ("Usar este").
#[tauri::command]
pub fn sync_difference_use(app: AppHandle, db: State<'_, Arc<Database>>, id: i64) -> AppResult<()> {
    db.with(|c| {
        let me = engine::device_id(c)?.unwrap_or_default();
        let schema = Schema::load(c)?;
        engine::use_diff(c, &schema, id, &me, now())
    })?;
    let _ = app.emit("sync-changed", ());
    service::kick(&app);
    Ok(())
}

/// Keeps the value in the row ("Manter").
#[tauri::command]
pub fn sync_difference_dismiss(db: State<'_, Arc<Database>>, id: i64) -> AppResult<()> {
    db.with(|c| engine::dismiss_diff(c, id, now()))
}

/// Carry files too (videos, images) on this device, or stop.
#[tauri::command]
pub fn sync_files_set(app: AppHandle, on: bool) -> AppResult<()> {
    service::set_files(&app, on).map_err(err)
}

/// Where a stored file is on this device: the path itself, or the copy that
/// came from another device.
#[tauri::command]
pub fn file_resolve(app: AppHandle, path: String) -> String {
    service::resolve(&app, &path)
}
