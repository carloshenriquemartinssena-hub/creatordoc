//! The hidden app folder (appDataFolder) of the user's Google Drive, through
//! the Drive API v3. Only files IMUNIXX created there are visible to it.
//! https://developers.google.com/workspace/drive/api/guides/appdata

use serde::Deserialize;

use super::google::network;
use super::remote::{Remote, RemoteFile, SyncError};
use crate::ai::oauth::encode;

const API: &str = "https://www.googleapis.com/drive/v3";
const UPLOAD: &str = "https://www.googleapis.com/upload/drive/v3";
/// Above this, a resumable upload instead of a single request.
const SIMPLE_LIMIT: usize = 4 * 1024 * 1024;
const BOUNDARY: &str = "imunixx-sync-boundary-7c1e";
/// Piece of a large file per request (a multiple of 256 KiB, as Drive asks).
const PIECE: u64 = 8 * 1024 * 1024;

pub struct Drive {
    pub client: reqwest::Client,
    pub token: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ListPage {
    #[serde(default)]
    next_page_token: Option<String>,
    #[serde(default)]
    files: Vec<ListFile>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ListFile {
    id: String,
    name: String,
    #[serde(default)]
    modified_time: Option<String>,
}

fn millis(rfc3339: Option<&str>) -> i64 {
    rfc3339
        .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
        .map(|d| d.timestamp_millis())
        .unwrap_or(0)
}

fn parse_page(body: &str) -> Result<(Vec<RemoteFile>, Option<String>), SyncError> {
    let page: ListPage = serde_json::from_str(body).map_err(|_| SyncError::Other("Resposta inesperada do Google Drive.".into()))?;
    let files = page
        .files
        .into_iter()
        .map(|f| RemoteFile { modified: millis(f.modified_time.as_deref()), id: f.id, name: f.name })
        .collect();
    Ok((files, page.next_page_token))
}

/// multipart/related body: the file's metadata, then its bytes.
fn multipart(name: &str, bytes: &[u8]) -> Vec<u8> {
    let meta = serde_json::json!({ "name": name, "parents": ["appDataFolder"] }).to_string();
    let mut body = Vec::with_capacity(bytes.len() + meta.len() + 256);
    body.extend_from_slice(format!("--{BOUNDARY}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta}\r\n").as_bytes());
    body.extend_from_slice(format!("--{BOUNDARY}\r\nContent-Type: application/octet-stream\r\n\r\n").as_bytes());
    body.extend_from_slice(bytes);
    body.extend_from_slice(format!("\r\n--{BOUNDARY}--\r\n").as_bytes());
    body
}

/// Turns an answer of the Drive API into a result the user can act on.
fn check(status: u16, body: &str) -> Result<(), SyncError> {
    match status {
        200..=299 => Ok(()),
        401 => Err(SyncError::Auth("O acesso ao Google Drive expirou. Conecte de novo.".into())),
        403 if body.contains("storageQuotaExceeded") => {
            Err(SyncError::Other("O seu Google Drive está cheio: libere espaço para continuar sincronizando.".into()))
        }
        403 if body.contains("RateLimitExceeded") || body.contains("rateLimitExceeded") => {
            Err(SyncError::Offline("O Google pediu uma pausa. A sincronização tenta de novo em instantes.".into()))
        }
        403 if body.contains("accessNotConfigured") || body.contains("SERVICE_DISABLED") => {
            Err(SyncError::Other("A API do Google Drive não está ativada no projeto do IMUNIXX.".into()))
        }
        403 => Err(SyncError::Auth("O Google não permitiu o acesso à pasta do IMUNIXX. Conecte de novo.".into())),
        429 | 500..=599 => Err(SyncError::Offline(format!("O Google Drive está ocupado agora (erro {status})."))),
        _ => Err(SyncError::Other(format!("O Google Drive recusou o pedido (erro {status})."))),
    }
}

impl Drive {
    fn auth(&self, rb: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        rb.header("Authorization", format!("Bearer {}", self.token))
    }

    async fn send(&self, rb: reqwest::RequestBuilder) -> Result<reqwest::Response, SyncError> {
        let res = self.auth(rb).send().await.map_err(network)?;
        let status = res.status().as_u16();
        if (200..300).contains(&status) {
            return Ok(res);
        }
        let body = res.text().await.unwrap_or_default();
        check(status, &body)?;
        unreachable!("check accepts only 2xx")
    }

    /// The e-mail of the signed-in account, shown so the user knows which Drive is used.
    pub async fn account(&self) -> Result<String, SyncError> {
        let res = self.send(self.client.get(format!("{API}/about?fields=user(emailAddress)"))).await?;
        let v: serde_json::Value = res.json().await.map_err(network)?;
        Ok(v.pointer("/user/emailAddress").and_then(|e| e.as_str()).unwrap_or("").to_string())
    }
}

impl Remote for Drive {
    async fn list(&self) -> Result<Vec<RemoteFile>, SyncError> {
        let mut out = Vec::new();
        let mut token: Option<String> = None;
        loop {
            let mut url = format!(
                "{API}/files?spaces=appDataFolder&pageSize=1000&fields={}&q={}",
                encode("nextPageToken,files(id,name,modifiedTime)"),
                encode("trashed = false"),
            );
            if let Some(t) = &token {
                url.push_str(&format!("&pageToken={}", encode(t)));
            }
            let body = self.send(self.client.get(url)).await?.text().await.map_err(network)?;
            let (files, next) = parse_page(&body)?;
            out.extend(files);
            match next {
                Some(t) if !t.is_empty() => token = Some(t),
                _ => break,
            }
        }
        Ok(out)
    }

    async fn download(&self, id: &str) -> Result<Vec<u8>, SyncError> {
        let res = self.send(self.client.get(format!("{API}/files/{}?alt=media", encode(id)))).await?;
        Ok(res.bytes().await.map_err(network)?.to_vec())
    }

    async fn create(&self, name: &str, bytes: Vec<u8>) -> Result<String, SyncError> {
        let res = if bytes.len() <= SIMPLE_LIMIT {
            self.send(
                self.client
                    .post(format!("{UPLOAD}/files?uploadType=multipart&fields=id"))
                    .header("Content-Type", format!("multipart/related; boundary={BOUNDARY}"))
                    .body(multipart(name, &bytes)),
            )
            .await?
        } else {
            let meta = serde_json::json!({ "name": name, "parents": ["appDataFolder"] }).to_string();
            let start = self
                .send(
                    self.client
                        .post(format!("{UPLOAD}/files?uploadType=resumable&fields=id"))
                        .header("Content-Type", "application/json; charset=UTF-8")
                        .header("X-Upload-Content-Type", "application/octet-stream")
                        .body(meta),
                )
                .await?;
            let location = start
                .headers()
                .get("location")
                .and_then(|v| v.to_str().ok())
                .ok_or_else(|| SyncError::Other("O Google Drive não aceitou o envio.".into()))?
                .to_string();
            self.send(self.client.put(location).header("Content-Type", "application/octet-stream").body(bytes)).await?
        };
        let v: serde_json::Value = res.json().await.map_err(network)?;
        v.get("id")
            .and_then(|i| i.as_str())
            .map(str::to_string)
            .ok_or_else(|| SyncError::Other("O Google Drive não devolveu o arquivo enviado.".into()))
    }

    async fn replace(&self, id: &str, bytes: Vec<u8>) -> Result<(), SyncError> {
        self.send(
            self.client
                .patch(format!("{UPLOAD}/files/{}?uploadType=media", encode(id)))
                .header("Content-Type", "application/octet-stream")
                .body(bytes),
        )
        .await?;
        Ok(())
    }

    async fn delete(&self, id: &str) -> Result<(), SyncError> {
        let res = self.auth(self.client.delete(format!("{API}/files/{}", encode(id)))).send().await.map_err(network)?;
        let status = res.status().as_u16();
        if status == 404 {
            return Ok(()); // already gone
        }
        let body = res.text().await.unwrap_or_default();
        check(status, &body)
    }

    async fn upload_path(&self, name: &str, path: &std::path::Path, size: u64) -> Result<String, SyncError> {
        use std::io::{Read, Seek, SeekFrom};
        let io = |e: std::io::Error| SyncError::Other(format!("o arquivo não pôde ser lido: {e}"));
        let meta = serde_json::json!({ "name": name, "parents": ["appDataFolder"] }).to_string();
        let start = self
            .send(
                self.client
                    .post(format!("{UPLOAD}/files?uploadType=resumable&fields=id"))
                    .header("Content-Type", "application/json; charset=UTF-8")
                    .header("X-Upload-Content-Type", "application/octet-stream")
                    .header("X-Upload-Content-Length", size.to_string())
                    .body(meta),
            )
            .await?;
        let location = start
            .headers()
            .get("location")
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| SyncError::Other("O Google Drive não aceitou o envio.".into()))?
            .to_string();
        let mut file = std::fs::File::open(path).map_err(io)?;
        let mut from = 0u64;
        loop {
            let len = PIECE.min(size - from);
            let mut buf = vec![0u8; len as usize];
            file.seek(SeekFrom::Start(from)).map_err(io)?;
            file.read_exact(&mut buf).map_err(io)?;
            let to = from + len;
            let res = self
                .auth(
                    self.client
                        .put(&location)
                        .header("Content-Type", "application/octet-stream")
                        .header("Content-Range", format!("bytes {from}-{}/{size}", to.saturating_sub(1)))
                        .body(buf),
                )
                .send()
                .await
                .map_err(network)?;
            let status = res.status().as_u16();
            if status == 308 {
                // Resume Incomplete: Drive says how much it has.
                from = res
                    .headers()
                    .get("range")
                    .and_then(|v| v.to_str().ok())
                    .and_then(|r| r.rsplit('-').next())
                    .and_then(|n| n.parse::<u64>().ok())
                    .map(|n| n + 1)
                    .unwrap_or(to);
                continue;
            }
            let body = res.text().await.unwrap_or_default();
            check(status, &body)?;
            let v: serde_json::Value = serde_json::from_str(&body).unwrap_or_default();
            return v
                .get("id")
                .and_then(|i| i.as_str())
                .map(str::to_string)
                .ok_or_else(|| SyncError::Other("O Google Drive não devolveu o arquivo enviado.".into()));
        }
    }

    async fn download_to(&self, id: &str, size: u64, dest: &std::path::Path) -> Result<(), SyncError> {
        use std::io::Write;
        let io = |e: std::io::Error| SyncError::Other(format!("o arquivo não pôde ser gravado: {e}"));
        let mut out = std::fs::File::create(dest).map_err(io)?;
        let mut from = 0u64;
        while from < size {
            let to = (from + PIECE).min(size) - 1;
            let res = self
                .send(
                    self.client
                        .get(format!("{API}/files/{}?alt=media", encode(id)))
                        .header("Range", format!("bytes={from}-{to}")),
                )
                .await?;
            let bytes = res.bytes().await.map_err(network)?;
            if bytes.is_empty() {
                return Err(SyncError::Other("O Google Drive entregou o arquivo pela metade.".into()));
            }
            out.write_all(&bytes).map_err(io)?;
            from += bytes.len() as u64;
        }
        out.flush().map_err(io)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_list_page() {
        let (files, next) = parse_page(
            r#"{"nextPageToken":"p2","files":[{"id":"a1","name":"imx1-d-x.json","modifiedTime":"2026-12-20T17:00:00.000Z"},{"id":"a2","name":"y"}]}"#,
        )
        .unwrap();
        assert_eq!(next.as_deref(), Some("p2"));
        assert_eq!(files[0].modified, 1_797_786_000_000);
        assert_eq!(files[1].modified, 0);
        let (files, next) = parse_page(r#"{"files":[]}"#).unwrap();
        assert!(files.is_empty() && next.is_none());
    }

    #[test]
    fn multipart_carries_metadata_then_bytes() {
        let body = multipart("imx1-c-a-0000000001.json.gz", &[1, 2, 3]);
        let text = String::from_utf8_lossy(&body);
        assert!(text.starts_with(&format!("--{BOUNDARY}\r\nContent-Type: application/json")));
        assert!(text.contains(r#""parents":["appDataFolder"]"#));
        assert!(text.ends_with(&format!("\r\n--{BOUNDARY}--\r\n")));
        assert!(body.windows(3).any(|w| w == [1, 2, 3]));
    }

    #[test]
    fn errors_say_what_to_do() {
        assert!(matches!(check(401, ""), Err(SyncError::Auth(_))));
        assert!(matches!(check(403, "userRateLimitExceeded"), Err(SyncError::Offline(_))));
        assert!(matches!(check(403, "storageQuotaExceeded"), Err(SyncError::Other(m)) if m.contains("cheio")));
        assert!(matches!(check(503, ""), Err(SyncError::Offline(_))));
        assert!(check(200, "").is_ok());
    }
}
