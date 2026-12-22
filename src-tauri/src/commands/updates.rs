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

#[cfg_attr(desktop, allow(dead_code))]
const RELEASES: &str = "https://github.com/carloshenriquemartinssena-hub/creatordoc-releases/releases/download";
/// An APK smaller than this is not ours (an error page, a cut download).
#[cfg_attr(desktop, allow(dead_code))]
const APK_MIN: u64 = 1_000_000;
#[cfg_attr(desktop, allow(dead_code))]
const APK_MAX: u64 = 400_000_000;

/// The APK of exactly the version the check found, not whatever is newest now.
#[cfg_attr(desktop, allow(dead_code))]
fn apk_url(version: &str) -> Result<String, String> {
    let ok = !version.is_empty() && version.len() <= 20 && version.split('.').count() == 3 && version.split('.').all(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()));
    if !ok {
        return Err("Versão inválida.".into());
    }
    Ok(format!("{RELEASES}/v{version}/IMUNIXX-android.apk"))
}

/// An APK is a zip file: it starts with the zip signature.
#[cfg_attr(desktop, allow(dead_code))]
fn looks_like_apk(head: &[u8], size: u64) -> bool {
    head.starts_with(b"PK\x03\x04") && (APK_MIN..=APK_MAX).contains(&size)
}

#[cfg_attr(desktop, allow(dead_code))]
#[derive(Clone, Serialize)]
struct DownloadProgress {
    received: u64,
    total: Option<u64>,
}

/// Android: downloads the new version's APK into the app's cache, emitting
/// `update:download` as it goes, and opens Android's installer on it. Android
/// installs over this copy only if the signature matches, so data stays.
#[tauri::command]
pub async fn update_install_apk(app: tauri::AppHandle, version: String) -> AppResult<()> {
    #[cfg(mobile)]
    {
        use tauri::{Emitter, Manager};
        use std::io::Write;

        let url = apk_url(version.trim()).map_err(AppError::Invalid)?;
        let dir = app.path().app_cache_dir().map_err(|e| AppError::Other(e.to_string()))?.join("atualizacao");
        // Only this folder's own leftovers from an earlier update are cleared.
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir)?;
        let path = dir.join(format!("IMUNIXX-{}.apk", version.trim()));

        let client = crate::net::builder()
            .connect_timeout(std::time::Duration::from_secs(20))
            .build()
            .map_err(|e| AppError::Other(e.to_string()))?;
        let mut res = client.get(&url).send().await.map_err(|_| AppError::Other(OFFLINE.into()))?;
        if !res.status().is_success() {
            return Err(AppError::Other(format!("O GitHub respondeu {} ao baixar a versão nova. Tente mais tarde.", res.status().as_u16())));
        }
        let total = res.content_length();
        let mut file = std::fs::File::create(&path)?;
        let mut received: u64 = 0;
        let mut head = Vec::new();
        let mut last_emit = 0u64;
        loop {
            let chunk = tokio::time::timeout(std::time::Duration::from_secs(60), res.chunk())
                .await
                .map_err(|_| AppError::Other(OFFLINE.into()))?
                .map_err(|_| AppError::Other(OFFLINE.into()))?;
            let Some(bytes) = chunk else { break };
            if head.len() < 4 {
                head.extend_from_slice(&bytes[..bytes.len().min(4 - head.len())]);
            }
            received += bytes.len() as u64;
            if received > APK_MAX {
                return Err(AppError::Other("O arquivo baixado não é a versão do IMUNIXX.".into()));
            }
            file.write_all(&bytes)?;
            if received - last_emit >= 512 * 1024 {
                last_emit = received;
                let _ = app.emit("update:download", DownloadProgress { received, total });
            }
        }
        file.flush()?;
        drop(file);
        if !looks_like_apk(&head, received) || total.is_some_and(|t| t != received) {
            let _ = std::fs::remove_file(&path);
            return Err(AppError::Other("O download veio incompleto. Toque em Atualizar de novo.".into()));
        }
        let _ = app.emit("update:download", DownloadProgress { received, total: Some(received) });
        log::info!("update apk downloaded: {received} bytes");
        crate::media::android::install_apk(&app, &path).await
    }
    #[cfg(desktop)]
    {
        let _ = (app, version);
        Err(AppError::Forbidden("A atualização por APK é só do celular.".into()))
    }
}

#[cfg(mobile)]
const OFFLINE: &str = "A conexão caiu durante o download. Confira a internet e toque em Atualizar de novo.";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_apk_of_the_version_found() {
        assert_eq!(
            apk_url("0.9.0").unwrap(),
            "https://github.com/carloshenriquemartinssena-hub/creatordoc-releases/releases/download/v0.9.0/IMUNIXX-android.apk"
        );
        for bad in ["", "0.9", "0.9.0/../x", "1.2.3.4", "a.b.c", "0.9.0 "] {
            assert!(apk_url(bad).is_err(), "{bad:?}");
        }
    }

    /// The screen's links (release notes, suggestions, the APK page…) go
    /// through the opener plugin, which refuses every URL unless its default
    /// scope is granted. Without it they failed silently (0.9.0 fix).
    #[test]
    fn links_from_the_screen_are_allowed() {
        let caps: serde_json::Value = serde_json::from_str(include_str!("../../capabilities/default.json")).unwrap();
        let perms: Vec<&str> = caps["permissions"].as_array().unwrap().iter().filter_map(|p| p.as_str()).collect();
        assert!(perms.contains(&"opener:allow-open-url"));
        assert!(perms.contains(&"opener:allow-default-urls"));
    }

    #[test]
    fn only_a_zip_of_a_plausible_size_is_installed() {
        assert!(looks_like_apk(b"PK\x03\x04", 40_000_000));
        assert!(!looks_like_apk(b"<!DO", 40_000_000));
        assert!(!looks_like_apk(b"PK\x03\x04", 5_000));
    }
}
