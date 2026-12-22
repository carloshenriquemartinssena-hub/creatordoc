//! TikTok (docs/adr/0017-tiktok.md): Login Kit for Desktop and the Content
//! Posting API in its draft form. The person connects their own TikTok
//! account; IMUNIXX reads the name and photo of the profile
//! (`user.info.basic`) and sends a video to the account's TikTok inbox
//! (`video.upload`), where the person finishes and posts it in the TikTok app.
//! Nothing is ever posted from here (`video.publish` is not asked for).
//!
//! Login on the computer: the browser opens TikTok's consent page with a PKCE
//! challenge (TikTok wants it in hex for desktop apps), TikTok sends the code
//! back to a listener on this computer, and the code is exchanged for tokens
//! kept in the OS vault (service.rs). On the phone the video goes to the
//! TikTok app through Android's share sheet instead (src/media).
//!
//! The client key and secret of the IMUNIXX app on TikTok for Developers come
//! from GitHub secrets at build time; without them the build has no TikTok.

pub mod service;

use std::time::Duration;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::ai::oauth::encode;

pub const AUTH_URL: &str = "https://www.tiktok.com/v2/auth/authorize/";
pub const API_BASE: &str = "https://open.tiktokapis.com";
/// Only these two: the profile basics and drafts in the inbox.
pub const SCOPES: &str = "user.info.basic,video.upload";
/// Where the app listens for the end of the login, on this computer only.
pub const REDIRECT_PORT: u16 = 47615;
pub const REDIRECT_PATH: &str = "/callback";
/// The redirect registered on TikTok for Developers (Login Kit → Desktop),
/// character for character: the listener above. TikTok only accepts localhost
/// addresses for desktop apps, so the site's callback page cannot be used. A
/// build can name another registered address in IMUNIXX_TIKTOK_REDIRECT_URI.
pub const DEFAULT_REDIRECT: &str = "http://localhost:47615/callback";
/// The callback page of the IMUNIXX site (kept for builds that set it).
#[allow(dead_code)]
pub const SITE_CALLBACK: &str = "https://carloshenriquemartinssena-hub.github.io/creatordoc-releases/callback.html";

pub fn redirect_uri() -> String {
    option_env!("IMUNIXX_TIKTOK_REDIRECT_URI")
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_REDIRECT)
        .to_string()
}

/// Files up to this size go in one piece; larger ones in pieces of [`CHUNK`].
const SINGLE_MAX: u64 = 64_000_000;
const CHUNK: u64 = 10_000_000;
/// TikTok's ceiling for a video file.
pub const VIDEO_MAX: u64 = 4_000_000_000;
const PUT_TIMEOUT: Duration = Duration::from_secs(600);
const CALL_TIMEOUT: Duration = Duration::from_secs(30);

pub fn client_key() -> Option<&'static str> {
    option_env!("IMUNIXX_TIKTOK_CLIENT_KEY").filter(|s| !s.trim().is_empty())
}

fn client_secret() -> &'static str {
    option_env!("IMUNIXX_TIKTOK_CLIENT_SECRET").unwrap_or("")
}

/// The keys are the sandbox's: TikTok gives sandbox apps client keys that start with "sb".
pub fn sandbox() -> bool {
    client_key().is_some_and(is_sandbox_key)
}

pub fn is_sandbox_key(key: &str) -> bool {
    key.trim().starts_with("sb")
}

/// This build has the IMUNIXX app on TikTok configured.
pub fn available() -> bool {
    client_key().is_some() && !client_secret().trim().is_empty()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TikTokError {
    /// The login is gone (revoked, expired): connect again.
    Auth(String),
    Offline(String),
    Other(String),
}

impl TikTokError {
    #[cfg_attr(not(test), allow(dead_code))]
    pub fn message(&self) -> &str {
        match self {
            TikTokError::Auth(m) | TikTokError::Offline(m) | TikTokError::Other(m) => m,
        }
    }
}

fn network(e: reqwest::Error) -> TikTokError {
    if e.is_timeout() {
        TikTokError::Offline("O TikTok demorou demais para responder. Tente de novo.".into())
    } else {
        TikTokError::Offline("Sem conexão com o TikTok. Confira a internet.".into())
    }
}

/// PKCE challenge as TikTok's Login Kit for Desktop wants it: the SHA-256 of
/// the verifier in lowercase hex (not base64url).
pub fn challenge_hex(verifier: &str) -> String {
    Sha256::digest(verifier.as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
}

pub fn auth_url(client_key: &str, redirect: &str, challenge: &str, state: &str) -> String {
    format!(
        "{AUTH_URL}?client_key={}&response_type=code&scope={}&redirect_uri={}&state={state}&code_challenge={challenge}&code_challenge_method=S256",
        encode(client_key),
        encode(SCOPES),
        encode(redirect),
    )
}

fn form(pairs: &[(&str, &str)]) -> String {
    pairs.iter().map(|(k, v)| format!("{k}={}", encode(v))).collect::<Vec<_>>().join("&")
}

/// What the vault keeps after a login (service.rs). Times are epoch ms.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Session {
    pub access_token: String,
    pub refresh_token: String,
    pub open_id: String,
    pub scope: String,
    pub expires_at: i64,
    pub refresh_expires_at: i64,
    #[serde(default)]
    pub display_name: String,
    #[serde(default)]
    pub avatar_url: String,
}

impl Session {
    pub fn can_upload(&self) -> bool {
        self.scope.split(',').any(|s| s.trim() == "video.upload")
    }
}

#[derive(Deserialize)]
struct TokenAnswer {
    #[serde(default)]
    access_token: String,
    #[serde(default)]
    refresh_token: String,
    #[serde(default)]
    open_id: String,
    #[serde(default)]
    scope: String,
    #[serde(default)]
    expires_in: i64,
    #[serde(default)]
    refresh_expires_in: i64,
    #[serde(default)]
    error: String,
}

#[derive(Deserialize, Default)]
struct ApiError {
    #[serde(default)]
    code: String,
    #[serde(default)]
    message: String,
}

#[derive(Deserialize)]
struct Envelope<T> {
    data: Option<T>,
    #[serde(default)]
    error: ApiError,
}

#[derive(Deserialize)]
struct UserData {
    user: UserInfo,
}

#[derive(Deserialize)]
pub struct UserInfo {
    #[serde(default)]
    pub display_name: String,
    #[serde(default)]
    pub avatar_url: String,
}

#[derive(Deserialize)]
struct InitData {
    publish_id: String,
    upload_url: String,
}

#[derive(Deserialize)]
struct StatusData {
    #[serde(default)]
    status: String,
    #[serde(default)]
    fail_reason: String,
}

/// Where a draft stands after the upload.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", tag = "state")]
pub enum DraftState {
    /// TikTok is still processing it; it shows up in the inbox when done.
    Processing,
    /// In the TikTok inbox: the person finishes it in the TikTok app.
    Inbox,
    /// Already posted in the TikTok app.
    Posted,
}

/// `(chunk_size, total_chunk_count)` as TikTok wants them: one piece up to
/// 64 MB; above that, pieces of 10 MB, the count rounded down and the last
/// piece carrying the rest (always under TikTok's 128 MB for the last one).
pub fn chunk_plan(size: u64) -> (u64, u64) {
    if size <= SINGLE_MAX {
        (size, 1)
    } else {
        (CHUNK, size / CHUNK)
    }
}

/// Inclusive byte range of piece `index`.
pub fn chunk_range(size: u64, chunk: u64, count: u64, index: u64) -> (u64, u64) {
    let first = index * chunk;
    let last = if index + 1 == count { size - 1 } else { first + chunk - 1 };
    (first, last)
}

/// The type TikTok expects for the file, from its name. TikTok takes MP4, MOV and WebM.
pub fn video_mime(name: &str) -> Option<&'static str> {
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase());
    match ext.as_deref() {
        Some("mp4") | Some("m4v") => Some("video/mp4"),
        Some("mov") => Some("video/quicktime"),
        Some("webm") => Some("video/webm"),
        _ => None,
    }
}

fn api_failure(code: &str, message: &str, status: u16) -> TikTokError {
    match code {
        "access_token_invalid" | "invalid_grant" | "invalid_token" => {
            TikTokError::Auth("O acesso ao TikTok expirou ou foi retirado. Conecte de novo em Configurações → TikTok.".into())
        }
        "scope_not_authorized" | "scope_permission_missed" => TikTokError::Auth(
            "A conta não autorizou o envio de vídeos. Conecte de novo e deixe a permissão de enviar vídeos marcada.".into(),
        ),
        "rate_limit_exceeded" => TikTokError::Other("O TikTok pediu um intervalo entre envios. Espere um minuto e tente de novo.".into()),
        "spam_risk_too_many_pending_share" => TikTokError::Other(
            "Há rascunhos demais esperando no TikTok (o limite é 5 em 24 horas). Termine ou descarte alguns no app do TikTok.".into(),
        ),
        "spam_risk_user_banned_from_posting" => TikTokError::Other("O TikTok não está deixando esta conta publicar agora.".into()),
        "file_format_check_failed" => TikTokError::Other("O TikTok não aceitou o formato do vídeo. Use MP4, MOV ou WebM.".into()),
        _ if status >= 500 => TikTokError::Offline(format!("O TikTok está com problemas agora (erro {status}). Tente mais tarde.")),
        _ => {
            log::warn!("tiktok api error {code}: {message}");
            TikTokError::Other(format!("O TikTok recusou o pedido ({code})."))
        }
    }
}

async fn envelope<T: serde::de::DeserializeOwned>(res: reqwest::Response) -> Result<T, TikTokError> {
    let status = res.status().as_u16();
    let text = res.text().await.map_err(network)?;
    // The error part first: on a refusal `data` is empty and would not read as T.
    let parsed: Option<Envelope<serde_json::Value>> = serde_json::from_str(&text).ok();
    match parsed {
        Some(e) if e.error.code.is_empty() || e.error.code == "ok" => {
            match e.data.filter(|_| status < 400).and_then(|d| serde_json::from_value(d).ok()) {
                Some(d) => Ok(d),
                None => Err(api_failure("", "", status.max(400))),
            }
        }
        Some(e) => Err(api_failure(&e.error.code, &e.error.message, status)),
        None if status >= 500 => Err(api_failure("", "", status)),
        None => Err(TikTokError::Other(format!("Resposta inesperada do TikTok (erro {status})."))),
    }
}

/// The calls to TikTok. `base` is the API host (a local test server in tests).
pub struct Api {
    pub http: reqwest::Client,
    pub base: String,
}

impl Api {
    pub fn new() -> Result<Self, TikTokError> {
        let http = crate::net::builder()
            .build()
            .map_err(|e| TikTokError::Other(format!("não foi possível preparar a conexão: {e}")))?;
        Ok(Self { http, base: API_BASE.into() })
    }

    async fn token_call(&self, body: String, now: i64) -> Result<Session, TikTokError> {
        let res = self
            .http
            .post(format!("{}/v2/oauth/token/", self.base))
            .timeout(CALL_TIMEOUT)
            .header("Content-Type", "application/x-www-form-urlencoded")
            .body(body)
            .send()
            .await
            .map_err(network)?;
        let status = res.status().as_u16();
        let text = res.text().await.map_err(network)?;
        let t: TokenAnswer = serde_json::from_str(&text).map_err(|_| api_failure("", "", status.max(400)))?;
        if t.access_token.is_empty() {
            return Err(if t.error == "invalid_grant" {
                api_failure("invalid_grant", "", status)
            } else if status >= 500 {
                api_failure("", "", status)
            } else {
                log::warn!("tiktok token error: {}", t.error);
                TikTokError::Other("O TikTok recusou o login. Tente conectar de novo.".into())
            });
        }
        Ok(Session {
            access_token: t.access_token,
            refresh_token: t.refresh_token,
            open_id: t.open_id,
            scope: t.scope,
            expires_at: now + t.expires_in.max(0) * 1000,
            refresh_expires_at: now + t.refresh_expires_in.max(0) * 1000,
            display_name: String::new(),
            avatar_url: String::new(),
        })
    }

    pub async fn exchange(&self, code: &str, verifier: &str, redirect: &str, now: i64) -> Result<Session, TikTokError> {
        let key = client_key().unwrap_or_default();
        let body = form(&[
            ("client_key", key),
            ("client_secret", client_secret()),
            ("code", code),
            ("grant_type", "authorization_code"),
            ("redirect_uri", redirect),
            ("code_verifier", verifier),
        ]);
        self.token_call(body, now).await
    }

    /// A new access token. TikTok also hands out a new refresh token, which replaces the old one.
    pub async fn refresh(&self, old: &Session, now: i64) -> Result<Session, TikTokError> {
        let key = client_key().unwrap_or_default();
        let body = form(&[
            ("client_key", key),
            ("client_secret", client_secret()),
            ("grant_type", "refresh_token"),
            ("refresh_token", &old.refresh_token),
        ]);
        let mut fresh = self.token_call(body, now).await?;
        if fresh.refresh_token.is_empty() {
            fresh.refresh_token = old.refresh_token.clone();
            fresh.refresh_expires_at = old.refresh_expires_at;
        }
        if fresh.open_id.is_empty() {
            fresh.open_id = old.open_id.clone();
        }
        if fresh.scope.is_empty() {
            fresh.scope = old.scope.clone();
        }
        fresh.display_name = old.display_name.clone();
        fresh.avatar_url = old.avatar_url.clone();
        Ok(fresh)
    }

    /// Ends the app's access on TikTok's side (best effort: the local copy goes either way).
    pub async fn revoke(&self, token: &str) {
        let key = client_key().unwrap_or_default();
        let _ = self
            .http
            .post(format!("{}/v2/oauth/revoke/", self.base))
            .timeout(CALL_TIMEOUT)
            .header("Content-Type", "application/x-www-form-urlencoded")
            .body(form(&[("client_key", key), ("client_secret", client_secret()), ("token", token)]))
            .send()
            .await;
    }

    pub async fn user_info(&self, access: &str) -> Result<UserInfo, TikTokError> {
        let res = self
            .http
            .get(format!("{}/v2/user/info/?fields=open_id,avatar_url,display_name", self.base))
            .timeout(CALL_TIMEOUT)
            .bearer_auth(access)
            .send()
            .await
            .map_err(network)?;
        Ok(envelope::<UserData>(res).await?.user)
    }

    /// The upload address must be TikTok's, over HTTPS (in tests, the test server).
    fn check_upload_url(&self, url: &str) -> Result<(), TikTokError> {
        #[cfg(test)]
        if url.starts_with(&format!("{}/", self.base)) {
            return Ok(());
        }
        let authority = url.strip_prefix("https://").map(|rest| rest.split(['/', '?', '#']).next().unwrap_or(""));
        // No user part ("x.tiktokapis.com@elsewhere"): the host is what follows it.
        let host = authority.filter(|a| !a.contains('@')).map(|a| a.split(':').next().unwrap_or(""));
        match host {
            Some(h) if h == "tiktokapis.com" || h.ends_with(".tiktokapis.com") => Ok(()),
            _ => Err(TikTokError::Other("O TikTok devolveu um endereço de envio inesperado.".into())),
        }
    }

    /// Sends the file to the account's TikTok inbox. `progress(sent, total)` after each piece.
    pub async fn upload_draft(
        &self,
        access: &str,
        path: &std::path::Path,
        mut progress: impl FnMut(u64, u64),
    ) -> Result<String, TikTokError> {
        use tokio::io::AsyncReadExt;
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        let mime = video_mime(name).ok_or_else(|| TikTokError::Other("O TikTok aceita vídeos MP4, MOV ou WebM.".into()))?;
        let size = tokio::fs::metadata(path)
            .await
            .map_err(|_| TikTokError::Other("O vídeo não foi encontrado. Ele pode ter sido movido ou apagado.".into()))?
            .len();
        if size == 0 {
            return Err(TikTokError::Other("O arquivo do vídeo está vazio.".into()));
        }
        if size > VIDEO_MAX {
            return Err(TikTokError::Other("O TikTok aceita vídeos de até 4 GB.".into()));
        }
        let (chunk, count) = chunk_plan(size);
        let res = self
            .http
            .post(format!("{}/v2/post/publish/inbox/video/init/", self.base))
            .timeout(CALL_TIMEOUT)
            .bearer_auth(access)
            .json(&serde_json::json!({ "source_info": {
                "source": "FILE_UPLOAD", "video_size": size, "chunk_size": chunk, "total_chunk_count": count,
            }}))
            .send()
            .await
            .map_err(network)?;
        let init: InitData = envelope(res).await?;
        self.check_upload_url(&init.upload_url)?;

        let mut file = tokio::fs::File::open(path)
            .await
            .map_err(|_| TikTokError::Other("Não foi possível ler o vídeo.".into()))?;
        progress(0, size);
        for index in 0..count {
            let (first, last) = chunk_range(size, chunk, count, index);
            let mut body = vec![0u8; (last - first + 1) as usize];
            file.read_exact(&mut body)
                .await
                .map_err(|_| TikTokError::Other("Não foi possível ler o vídeo.".into()))?;
            let range = format!("bytes {first}-{last}/{size}");
            let mut attempt = 0;
            let status = loop {
                attempt += 1;
                let sent = self
                    .http
                    .put(&init.upload_url)
                    .timeout(PUT_TIMEOUT)
                    .header("Content-Type", mime)
                    .header("Content-Range", &range)
                    .body(body.clone())
                    .send()
                    .await;
                // A dropped line or a 5xx: send the same piece again, up to three times.
                let again = match &sent {
                    Ok(r) => r.status().is_server_error(),
                    Err(_) => true,
                };
                if again && attempt < 3 {
                    tokio::time::sleep(Duration::from_secs(2)).await;
                    continue;
                }
                break sent.map_err(network)?.status().as_u16();
            };
            match status {
                200..=299 => progress(last + 1, size),
                403 | 404 => {
                    return Err(TikTokError::Other("O prazo do envio acabou no TikTok (1 hora). Envie de novo.".into()));
                }
                _ => {
                    log::warn!("tiktok upload: piece {} of {count} answered {status}", index + 1);
                    return Err(TikTokError::Other(format!("O TikTok recusou uma parte do vídeo (erro {status}). Envie de novo.")));
                }
            }
        }
        Ok(init.publish_id)
    }

    pub async fn draft_state(&self, access: &str, publish_id: &str) -> Result<DraftState, TikTokError> {
        let res = self
            .http
            .post(format!("{}/v2/post/publish/status/fetch/", self.base))
            .timeout(CALL_TIMEOUT)
            .bearer_auth(access)
            .json(&serde_json::json!({ "publish_id": publish_id }))
            .send()
            .await
            .map_err(network)?;
        let data: StatusData = envelope(res).await?;
        match data.status.as_str() {
            "SEND_TO_USER_INBOX" => Ok(DraftState::Inbox),
            "PUBLISH_COMPLETE" => Ok(DraftState::Posted),
            "FAILED" => Err(TikTokError::Other(failure_text(&data.fail_reason))),
            _ => Ok(DraftState::Processing),
        }
    }
}

/// TikTok's image hosts (profile photos), over HTTPS.
pub fn is_tiktok_image(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else { return false };
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if authority.contains('@') {
        return false;
    }
    let host = authority.split(':').next().unwrap_or("");
    ["tiktokcdn.com", "tiktokcdn-us.com", "tiktokcdn-eu.com", "ibytedtos.com", "byteimg.com"]
        .iter()
        .any(|d| host == *d || host.ends_with(&format!(".{d}")))
}

fn failure_text(reason: &str) -> String {
    match reason {
        "file_format_check_failed" => "O TikTok não aceitou o formato do vídeo. Use MP4, MOV ou WebM.".into(),
        "duration_check_failed" => "A duração do vídeo está fora do que o TikTok aceita.".into(),
        "frame_rate_check_failed" => "A taxa de quadros do vídeo está fora do que o TikTok aceita (23 a 60 fps).".into(),
        "picture_size_check_failed" => "A resolução do vídeo está fora do que o TikTok aceita (360 a 4096 pixels).".into(),
        "video_pull_failed" | "internal" | "" => "O TikTok não conseguiu processar o vídeo. Envie de novo.".into(),
        other => format!("O TikTok não aceitou o vídeo ({other})."),
    }
}

#[cfg(test)]
mod tests;
