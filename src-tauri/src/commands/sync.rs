//! Sync between devices through the user's Google Drive (docs/adr/0016).

use tauri::AppHandle;

use crate::error::{AppError, AppResult};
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
