//! Comunidade e vitrine da Loja (0.13, ADR 0020). No server of our own:
//!
//! - the monthly highlights and the Store's item pool are a JSON file the
//!   product owner publishes from the admin page into the public releases
//!   repository; every app reads it from GitHub (`community_feed`);
//! - a creator who wants to compete sends a short summary of their month to
//!   the community's Discord channel through a webhook saved in GitHub
//!   (IMUNIXX_DISCORD_WEBHOOK) and baked into the build, only when they tap
//!   "Enviar minha candidatura" after seeing what goes.

use base64::Engine;
use reqwest::multipart::{Form, Part};
use std::time::Duration;

use crate::error::{AppError, AppResult};

const FEED_URL: &str =
    "https://raw.githubusercontent.com/carloshenriquemartinssena-hub/creatordoc-releases/main/feed/imunixx.json";
const MAX_FEED: usize = 4 * 1024 * 1024;
const MAX_AVATAR: usize = 512 * 1024;

fn webhook() -> Option<String> {
    option_env!("IMUNIXX_DISCORD_WEBHOOK")
        .map(|s| s.trim().to_string())
        .filter(|s| is_webhook(s))
}

/// Only a Discord webhook address is ever posted to.
pub fn is_webhook(url: &str) -> bool {
    ["https://discord.com/api/webhooks/", "https://discordapp.com/api/webhooks/", "https://ptb.discord.com/api/webhooks/", "https://canary.discord.com/api/webhooks/"]
        .iter()
        .any(|p| url.starts_with(p) && url.len() > p.len() + 10)
        && !url.contains(char::is_whitespace)
}

/// The published feed, as text (the interface validates it).
#[tauri::command]
pub async fn community_feed() -> AppResult<String> {
    let client = crate::net::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| AppError::Other(e.to_string()))?;
    let res = client
        .get(FEED_URL)
        .header("Cache-Control", "no-cache")
        .send()
        .await
        .map_err(|e| AppError::Other(format!("Sem conexão com a comunidade: {e}")))?;
    if !res.status().is_success() {
        return Err(AppError::Other(format!("A comunidade respondeu {}", res.status())));
    }
    let bytes = res.bytes().await.map_err(|e| AppError::Other(e.to_string()))?;
    if bytes.len() > MAX_FEED {
        return Err(AppError::Invalid("arquivo da comunidade grande demais".into()));
    }
    String::from_utf8(bytes.to_vec()).map_err(|_| AppError::Invalid("arquivo da comunidade ilegível".into()))
}

/// Whether this build can send applications (a webhook was saved in GitHub).
#[tauri::command]
pub fn community_apply_available() -> bool {
    webhook().is_some()
}

/// Posts the creator's application to the community channel. `payload` is the
/// Discord message JSON the interface built and showed; `avatar` an optional
/// base64 JPEG attached as avatar.jpg.
#[tauri::command]
pub async fn community_apply(payload: String, avatar: Option<String>) -> AppResult<()> {
    let url = webhook().ok_or_else(|| AppError::Forbidden("as candidaturas ainda não estão abertas nesta versão".into()))?;
    if payload.len() > 12_000 || serde_json::from_str::<serde_json::Value>(&payload).is_err() {
        return Err(AppError::Invalid("candidatura inválida".into()));
    }
    let mut form = Form::new().text("payload_json", payload);
    if let Some(b64) = avatar.filter(|a| !a.is_empty()) {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(b64.as_bytes())
            .map_err(|_| AppError::Invalid("foto inválida".into()))?;
        if bytes.len() > MAX_AVATAR {
            return Err(AppError::Invalid("foto grande demais".into()));
        }
        let part = Part::bytes(bytes).file_name("avatar.jpg").mime_str("image/jpeg").map_err(|e| AppError::Other(e.to_string()))?;
        form = form.part("files[0]", part);
    }
    let client = crate::net::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| AppError::Other(e.to_string()))?;
    let res = client
        .post(url)
        .multipart(form)
        .send()
        .await
        .map_err(|e| AppError::Other(format!("Não foi possível enviar: {e}")))?;
    if res.status().as_u16() == 429 {
        return Err(AppError::Other("Muitas candidaturas agora. Tente de novo em alguns minutos.".into()));
    }
    if !res.status().is_success() {
        return Err(AppError::Other(format!("O Discord recusou a candidatura ({})", res.status())));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_discord_webhooks() {
        assert!(is_webhook("https://discord.com/api/webhooks/123456/abcdefgh"));
        assert!(!is_webhook("https://discord.com/api/webhooks/"));
        assert!(!is_webhook("https://evil.example/api/webhooks/123456/abc"));
        assert!(!is_webhook("http://discord.com/api/webhooks/123456/abcdefgh"));
        assert!(!is_webhook("https://discord.com/api/webhooks/1 2/abcdefghijk"));
    }
}
