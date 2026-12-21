//! One-click sign-in with OpenRouter (OAuth 2.0 PKCE, no server of ours):
//! the browser opens OpenRouter's consent page, which redirects to a
//! listener on 127.0.0.1 with a one-time code; the code and the verifier are
//! exchanged for the user's own key, stored in the OS vault.
//! https://openrouter.ai/docs/guides/overview/auth/oauth

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

pub const AUTH_URL: &str = "https://openrouter.ai/auth";
pub const KEYS_URL: &str = "https://openrouter.ai/api/v1/auth/keys";
pub const WAIT: Duration = Duration::from_secs(300);

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/// Base64url without padding (RFC 7636 §A).
pub fn base64url(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 4 / 3 + 2);
    for chunk in bytes.chunks(3) {
        let n = (chunk[0] as u32) << 16 | (*chunk.get(1).unwrap_or(&0) as u32) << 8 | *chunk.get(2).unwrap_or(&0) as u32;
        let chars = chunk.len() + 1;
        for i in 0..chars {
            out.push(B64[((n >> (18 - 6 * i)) & 63) as usize] as char);
        }
    }
    out
}

pub fn random_token(bytes: usize) -> Result<String, String> {
    let mut buf = vec![0u8; bytes];
    getrandom::getrandom(&mut buf).map_err(|e| format!("gerador aleatório indisponível: {e}"))?;
    Ok(base64url(&buf))
}

pub fn challenge(verifier: &str) -> String {
    base64url(&Sha256::digest(verifier.as_bytes()))
}

pub fn auth_url(callback: &str, challenge: &str) -> String {
    format!("{AUTH_URL}?callback_url={}&code_challenge={challenge}&code_challenge_method=S256", encode(callback))
}

pub fn encode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(if bytes[i] == b'+' { b' ' } else { bytes[i] });
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// The `code` of a request line such as `GET /callback/<nonce>?code=abc HTTP/1.1`,
/// only when the path carries the expected nonce.
#[cfg(test)]
pub fn code_from_request(request: &str, nonce: &str) -> Option<String> {
    param_from_request(request, nonce, "code")
}

/// A query parameter of the expected callback request (`error=access_denied`, say).
#[cfg(test)]
pub fn param_from_request(request: &str, nonce: &str, name: &str) -> Option<String> {
    param_at(request, &format!("/callback/{nonce}"), name)
}

/// A query parameter of a `GET` to exactly `path`.
pub fn param_at(request: &str, path: &str, name: &str) -> Option<String> {
    let line = request.lines().next()?;
    let mut parts = line.split_whitespace();
    if parts.next()? != "GET" {
        return None;
    }
    let target = parts.next()?;
    let (at, query) = target.split_once('?')?;
    if at != path {
        return None;
    }
    query.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=')?;
        (k == name && !v.is_empty()).then(|| decode(v))
    })
}

const PAGE_OK: &str = "<!doctype html><meta charset=utf-8><title>IMUNIXX</title><body style=\"font:16px system-ui;background:#16171a;color:#e8e6e1;display:grid;place-items:center;height:100vh;margin:0\"><div><h1 style=\"font-size:20px\">Conectado.</h1><p>Pode fechar esta aba e voltar ao IMUNIXX.</p></div>";
const PAGE_BAD: &str = "<!doctype html><meta charset=utf-8><title>IMUNIXX</title><body style=\"font:16px system-ui;background:#16171a;color:#e8e6e1;display:grid;place-items:center;height:100vh;margin:0\"><div><h1 style=\"font-size:20px\">Não deu certo.</h1><p>Volte ao IMUNIXX e tente conectar de novo.</p></div>";

/// A listener on 127.0.0.1 with a random port and path. The browser opens
/// `localhost`, which can resolve to ::1 first, so the same port is also
/// listened on over IPv6 when the system allows it.
pub struct Callback {
    listener: TcpListener,
    v6: Option<TcpListener>,
    pub url: String,
    /// The path the browser comes back to.
    path: String,
    /// When set, the redirect must carry this `state` (fixed addresses have no secret path).
    state: Option<String>,
}

impl Callback {
    pub async fn bind() -> Result<Self, String> {
        let listener = TcpListener::bind("127.0.0.1:0").await.map_err(|e| format!("não foi possível abrir a porta local: {e}"))?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        let v6 = TcpListener::bind(("::1", port)).await.ok();
        let nonce = random_token(16)?;
        Ok(Self { url: format!("http://localhost:{port}/callback/{nonce}"), listener, v6, path: format!("/callback/{nonce}"), state: None })
    }

    /// A fixed address (`http://localhost:<port><path>`), for services that
    /// accept only a redirect registered in advance, character for character
    /// (TikTok). The random `state` takes the place of the secret path.
    #[cfg_attr(mobile, allow(dead_code))]
    pub async fn bind_fixed(port: u16, path: &str, state: &str) -> Result<Self, String> {
        let listener = TcpListener::bind(("127.0.0.1", port))
            .await
            .map_err(|_| format!("A porta {port} deste computador está ocupada por outro programa. Feche-o e tente de novo."))?;
        let v6 = TcpListener::bind(("::1", port)).await.ok();
        Ok(Self { url: format!("http://localhost:{port}{path}"), listener, v6, path: path.to_string(), state: Some(state.to_string()) })
    }

    /// The same, with the address written as 127.0.0.1, as Google asks of
    /// desktop apps (no name lookup can send the code elsewhere).
    #[cfg_attr(mobile, allow(dead_code))]
    pub async fn bind_ip() -> Result<Self, String> {
        let mut cb = Self::bind().await?;
        cb.url = cb.url.replacen("http://localhost:", "http://127.0.0.1:", 1);
        Ok(cb)
    }

    async fn accept(&self) -> std::io::Result<(tokio::net::TcpStream, std::net::SocketAddr)> {
        match &self.v6 {
            Some(v6) => tokio::select! {
                r = self.listener.accept() => r,
                r = v6.accept() => r,
            },
            None => self.listener.accept().await,
        }
    }

    /// Waits for the browser to come back, up to `wait`, or until `cancel` is set.
    pub async fn code(self, wait: Duration, cancel: Arc<AtomicBool>) -> Result<String, String> {
        let deadline = tokio::time::Instant::now() + wait;
        loop {
            if cancel.load(Ordering::SeqCst) {
                return Err("Conexão cancelada.".into());
            }
            let accept = tokio::time::timeout(Duration::from_millis(500), self.accept()).await;
            if tokio::time::Instant::now() > deadline {
                return Err("O tempo para concluir o login acabou. Tente de novo.".into());
            }
            let Ok(Ok((mut stream, _))) = accept else { continue };
            let mut buf = vec![0u8; 8192];
            let n = match tokio::time::timeout(Duration::from_secs(5), stream.read(&mut buf)).await {
                Ok(Ok(n)) => n,
                _ => continue,
            };
            let request = String::from_utf8_lossy(&buf[..n]);
            let ours = match &self.state {
                Some(state) => param_at(&request, &self.path, "state").as_deref() == Some(state.as_str()),
                None => true,
            };
            let code = if ours { param_at(&request, &self.path, "code") } else { None };
            let refused = ours && code.is_none() && param_at(&request, &self.path, "error").is_some();
            let page = if code.is_some() { PAGE_OK } else { PAGE_BAD };
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{page}",
                page.len()
            );
            let _ = stream.write_all(response.as_bytes()).await;
            let _ = stream.shutdown().await;
            if let Some(code) = code {
                return Ok(code);
            }
            if refused {
                return Err("O login não foi autorizado no navegador.".into());
            }
            // Favicon requests and strays: keep waiting for the real redirect.
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rfc7636_example() {
        // RFC 7636 appendix B.
        let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        assert_eq!(challenge(verifier), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
        assert_eq!(base64url(b"f"), "Zg");
        assert_eq!(base64url(b"fo"), "Zm8");
        assert_eq!(base64url(b"foo"), "Zm9v");
    }

    #[test]
    fn reads_only_the_expected_callback() {
        let req = "GET /callback/abc?code=x%2By&other=1 HTTP/1.1\r\nHost: localhost\r\n\r\n";
        assert_eq!(code_from_request(req, "abc").as_deref(), Some("x+y"));
        assert_eq!(code_from_request(req, "zzz"), None);
        assert_eq!(code_from_request("GET /favicon.ico HTTP/1.1", "abc"), None);
        assert_eq!(code_from_request("POST /callback/abc?code=1 HTTP/1.1", "abc"), None);
        assert_eq!(code_from_request("GET /callback/abc?code= HTTP/1.1", "abc"), None);
    }

    #[test]
    fn auth_url_is_encoded() {
        let u = auth_url("http://localhost:1234/callback/n", "ch");
        assert_eq!(u, "https://openrouter.ai/auth?callback_url=http%3A%2F%2Flocalhost%3A1234%2Fcallback%2Fn&code_challenge=ch&code_challenge_method=S256");
    }

    #[tokio::test(flavor = "current_thread")]
    async fn callback_round_trip() {
        let cb = Callback::bind().await.unwrap();
        let url = cb.url.clone();
        let cancel = Arc::new(AtomicBool::new(false));
        let waiter = tokio::spawn(cb.code(Duration::from_secs(10), cancel));
        let rest = url.strip_prefix("http://localhost:").unwrap();
        let (port, path) = rest.split_once('/').unwrap();
        let mut s = tokio::net::TcpStream::connect(format!("127.0.0.1:{port}")).await.unwrap();
        s.write_all(format!("GET /{path}?code=OK123 HTTP/1.1\r\n\r\n").as_bytes()).await.unwrap();
        let mut body = String::new();
        s.read_to_string(&mut body).await.unwrap();
        assert!(body.contains("Conectado"));
        assert_eq!(waiter.await.unwrap().unwrap(), "OK123");
    }

    #[tokio::test(flavor = "current_thread")]
    async fn callback_over_ipv6_when_available() {
        let cb = Callback::bind().await.unwrap();
        if cb.v6.is_none() {
            return; // no IPv6 loopback on this machine
        }
        let url = cb.url.clone();
        let waiter = tokio::spawn(cb.code(Duration::from_secs(10), Arc::new(AtomicBool::new(false))));
        let (port, path) = url.strip_prefix("http://localhost:").unwrap().split_once('/').unwrap();
        let mut s = tokio::net::TcpStream::connect(format!("[::1]:{port}")).await.unwrap();
        s.write_all(format!("GET /{path}?code=V6 HTTP/1.1\r\n\r\n").as_bytes()).await.unwrap();
        let mut body = String::new();
        s.read_to_string(&mut body).await.unwrap();
        assert_eq!(waiter.await.unwrap().unwrap(), "V6");
    }

    #[tokio::test(flavor = "current_thread")]
    async fn a_refusal_in_the_browser_ends_the_wait() {
        let cb = Callback::bind_ip().await.unwrap();
        assert!(cb.url.starts_with("http://127.0.0.1:"));
        let url = cb.url.clone();
        let waiter = tokio::spawn(cb.code(Duration::from_secs(10), Arc::new(AtomicBool::new(false))));
        let (port, path) = url.strip_prefix("http://127.0.0.1:").unwrap().split_once('/').unwrap();
        let mut s = tokio::net::TcpStream::connect(format!("127.0.0.1:{port}")).await.unwrap();
        s.write_all(format!("GET /{path}?error=access_denied HTTP/1.1\r\n\r\n").as_bytes()).await.unwrap();
        let mut body = String::new();
        s.read_to_string(&mut body).await.unwrap();
        assert!(waiter.await.unwrap().is_err());
    }

    #[tokio::test(flavor = "current_thread")]
    async fn a_fixed_address_takes_only_its_own_state() {
        let cb = Callback::bind_fixed(0, "/callback", "st4te").await.unwrap();
        let port = cb.listener.local_addr().unwrap().port();
        let waiter = tokio::spawn(cb.code(Duration::from_secs(10), Arc::new(AtomicBool::new(false))));
        for (query, expect) in [("code=FORGED&state=other", "Não deu certo"), ("code=C%2A1&scopes=user.info.basic&state=st4te", "Conectado")] {
            let mut s = tokio::net::TcpStream::connect(format!("127.0.0.1:{port}")).await.unwrap();
            s.write_all(format!("GET /callback?{query} HTTP/1.1\r\n\r\n").as_bytes()).await.unwrap();
            let mut body = String::new();
            s.read_to_string(&mut body).await.unwrap();
            assert!(body.contains(expect), "{query}");
        }
        assert_eq!(waiter.await.unwrap().unwrap(), "C*1");
    }

    #[tokio::test(flavor = "current_thread")]
    async fn cancel_stops_waiting() {
        let cb = Callback::bind().await.unwrap();
        let cancel = Arc::new(AtomicBool::new(true));
        assert!(cb.code(Duration::from_secs(10), cancel).await.is_err());
    }
}
