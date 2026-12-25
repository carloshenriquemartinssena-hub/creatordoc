//! TikTok: connect the account, send a video to its inbox (docs/adr/0017-tiktok.md).

use tauri::AppHandle;

use crate::error::{AppError, AppResult};
use crate::tiktok::service::{self, StatusView};
use crate::tiktok::{DraftState, TikTokError};

fn err(e: TikTokError) -> AppError {
    match e {
        TikTokError::Auth(m) => AppError::Forbidden(m),
        TikTokError::Offline(m) | TikTokError::Other(m) => AppError::Other(m),
    }
}

#[tauri::command]
pub async fn tiktok_status(app: AppHandle) -> AppResult<StatusView> {
    service::status(&app).await.map_err(err)
}

/// Returns the name of the connected TikTok account.
#[tauri::command]
pub async fn tiktok_connect(app: AppHandle) -> AppResult<String> {
    service::connect(&app).await.map_err(err)
}

#[tauri::command]
pub fn tiktok_cancel_connect(app: AppHandle) {
    service::cancel_connect(&app)
}

#[tauri::command]
pub async fn tiktok_disconnect(app: AppHandle) -> AppResult<()> {
    service::disconnect(&app).await.map_err(err)
}

/// Sends the video to the account's TikTok inbox as a draft.
#[tauri::command]
pub async fn tiktok_upload(app: AppHandle, path: String) -> AppResult<DraftState> {
    let path = crate::sync::service::resolve(&app, &path);
    service::upload(&app, &path).await.map_err(err)
}
