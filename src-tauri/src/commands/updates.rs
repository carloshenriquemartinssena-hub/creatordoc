//! Android has no in-app installer: the app reads the same public latest.json
//! the Windows updater uses and offers to download the new APK. Nothing about
//! the user is sent, only an ordinary download request.

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

const LATEST_JSON: &str = "https://github.com/carloshenriquemartinssena-hub/creatordoc-releases/releases/latest/download/latest.json";

#[derive(Deserialize)]
struct LatestFile {
    version: String,
    #[serde(default)]
    notes: String,
    #[serde(default)]
    pub_date: Option<String>,
}

#[derive(Serialize)]
pub struct Latest {
    pub version: String,
    pub notes: String,
    pub date: Option<String>,
}

#[tauri::command]
pub async fn update_latest() -> AppResult<Latest> {
    let client = crate::sync::google::client().map_err(|e| AppError::Other(e.message().to_string()))?;
    let res = client
        .get(LATEST_JSON)
        .timeout(std::time::Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| AppError::Other(format!("network: {e}")))?;
    if !res.status().is_success() {
        return Err(AppError::Other(format!("O GitHub respondeu {}.", res.status().as_u16())));
    }
    let f: LatestFile = res.json().await.map_err(|e| AppError::Other(format!("arquivo de versões inválido: {e}")))?;
    Ok(Latest { version: f.version.trim_start_matches('v').to_string(), notes: f.notes, date: f.pub_date })
}
