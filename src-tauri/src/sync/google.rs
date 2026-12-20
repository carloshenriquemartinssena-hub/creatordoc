//! Google sign-in for sync, with the narrowest Drive permission there is:
//! `drive.appdata`, a hidden folder only IMUNIXX can see. It cannot read or
//! list any other file of the user's Drive.
//!
//! On the computer: OAuth 2.0 for desktop apps (browser, PKCE, a listener on
//! 127.0.0.1), with the refresh token in the OS vault. On Android, Google
//! Identity Services hands out short-lived tokens itself (android.rs), so
//! nothing is stored there.
//! https://developers.google.com/identity/protocols/oauth2/native-app

use serde::Deserialize;

use super::remote::SyncError;
use crate::ai::oauth::encode;

pub const SCOPE: &str = "https://www.googleapis.com/auth/drive.appdata";
const AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const REVOKE_URL: &str = "https://oauth2.googleapis.com/revoke";

/// The OAuth client of the IMUNIXX project on Google Cloud, set when the app
/// is built (GitHub secrets IMUNIXX_GOOGLE_CLIENT_ID and _SECRET). Google
/// documents that the "secret" of a desktop client cannot stay secret in an
/// installed app and is not treated as one; it is still kept out of the
/// repository. Without them the build has no sync.
pub fn client_id() -> Option<&'static str> {
    option_env!("IMUNIXX_GOOGLE_CLIENT_ID").filter(|s| !s.trim().is_empty())
}

#[cfg_attr(mobile, allow(dead_code))]
fn client_secret() -> &'static str {
    option_env!("IMUNIXX_GOOGLE_CLIENT_SECRET").unwrap_or("")
}

#[cfg_attr(mobile, allow(dead_code))]
pub fn auth_url(client_id: &str, redirect: &str, challenge: &str, state: &str) -> String {
    format!(
        "{AUTH_URL}?client_id={}&redirect_uri={}&response_type=code&scope={}&code_challenge={challenge}&code_challenge_method=S256&state={state}&access_type=offline&prompt=consent",
        encode(client_id),
        encode(redirect),
        encode(SCOPE),
    )
}

fn form(pairs: &[(&str, &str)]) -> String {
    pairs.iter().map(|(k, v)| format!("{k}={}", encode(v))).collect::<Vec<_>>().join("&")
}

#[derive(Debug, Deserialize)]
pub struct Tokens {
    pub access_token: String,
    #[serde(default)]
    pub expires_in: i64,
    #[serde(default)]
    pub refresh_token: Option<String>,
    #[serde(default)]
    pub scope: String,
}

pub fn client() -> Result<reqwest::Client, SyncError> {
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(180))
        .connect_timeout(std::time::Duration::from_secs(20))
        .user_agent(concat!("IMUNIXX/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| SyncError::Other(format!("não foi possível preparar a conexão: {e}")))
}

pub fn network(e: reqwest::Error) -> SyncError {
    if e.is_timeout() {
        SyncError::Offline("O Google demorou demais para responder.".into())
    } else {
        SyncError::Offline("Sem conexão com o Google. Confira a internet.".into())
    }
}

async fn token_call(client: &reqwest::Client, body: String) -> Result<Tokens, SyncError> {
    let res = client
        .post(TOKEN_URL)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(body)
        .send()
        .await
        .map_err(network)?;
    let status = res.status().as_u16();
    let text = res.text().await.unwrap_or_default();
    match status {
        200..=299 => serde_json::from_str(&text).map_err(|_| SyncError::Other("Resposta inesperada do Google ao entrar.".into())),
        400 | 401 if text.contains("invalid_grant") => {
            Err(SyncError::Auth("O acesso ao Google Drive foi retirado ou expirou. Conecte de novo.".into()))
        }
        500..=599 => Err(SyncError::Offline(format!("O Google está com problemas agora (erro {status})."))),
        _ => Err(SyncError::Other(format!("O Google recusou o login (erro {status})."))),
    }
}

#[cfg_attr(mobile, allow(dead_code))]
pub async fn exchange(client: &reqwest::Client, code: &str, verifier: &str, redirect: &str) -> Result<Tokens, SyncError> {
    let id = client_id().ok_or_else(|| SyncError::Other("Esta versão do IMUNIXX não tem a sincronização configurada.".into()))?;
    let body = form(&[
        ("code", code),
        ("client_id", id),
        ("client_secret", client_secret()),
        ("code_verifier", verifier),
        ("redirect_uri", redirect),
        ("grant_type", "authorization_code"),
    ]);
    token_call(client, body).await
}

#[cfg_attr(mobile, allow(dead_code))]
pub async fn refresh(client: &reqwest::Client, refresh_token: &str) -> Result<Tokens, SyncError> {
    let id = client_id().ok_or_else(|| SyncError::Other("Esta versão do IMUNIXX não tem a sincronização configurada.".into()))?;
    let body = form(&[
        ("client_id", id),
        ("client_secret", client_secret()),
        ("refresh_token", refresh_token),
        ("grant_type", "refresh_token"),
    ]);
    token_call(client, body).await
}

/// Ends the app's access on Google's side (best effort: the local copy of the
/// token is removed either way).
pub async fn revoke(client: &reqwest::Client, token: &str) {
    let _ = client
        .post(REVOKE_URL)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(form(&[("token", token)]))
        .send()
        .await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auth_url_asks_only_for_the_app_folder() {
        let u = auth_url("123.apps.googleusercontent.com", "http://127.0.0.1:5000/callback/n", "ch", "st");
        assert!(u.starts_with("https://accounts.google.com/o/oauth2/v2/auth?client_id=123.apps.googleusercontent.com&"));
        assert!(u.contains("redirect_uri=http%3A%2F%2F127.0.0.1%3A5000%2Fcallback%2Fn"));
        assert!(u.contains("scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.appdata&"));
        assert!(u.contains("code_challenge_method=S256"));
        assert!(u.contains("access_type=offline"));
        assert!(!u.contains("drive.file") && !u.contains("auth%2Fdrive&"));
    }

    #[test]
    fn form_is_url_encoded() {
        assert_eq!(form(&[("a", "b c"), ("x", "1/2")]), "a=b%20c&x=1%2F2");
    }
}
