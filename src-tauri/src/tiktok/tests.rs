use std::sync::{Arc, Mutex};

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use super::*;

#[test]
fn challenge_is_hex_sha256() {
    // SHA-256("abc"), the FIPS 180-2 example.
    assert_eq!(challenge_hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
}

#[test]
fn auth_url_asks_only_for_profile_and_drafts() {
    let u = auth_url("aw123", "http://localhost:47615/callback", "ch", "st");
    assert!(u.starts_with("https://www.tiktok.com/v2/auth/authorize/?client_key=aw123&response_type=code&"));
    assert!(u.contains("scope=user.info.basic%2Cvideo.upload&"));
    assert!(u.contains("redirect_uri=http%3A%2F%2Flocalhost%3A47615%2Fcallback&"));
    assert!(u.contains("code_challenge=ch&code_challenge_method=S256"));
    assert!(!u.contains("video.publish"));
    assert_eq!(redirect_uri(), "https://carloshenriquemartinssena-hub.github.io/creatordoc-releases/callback.html");
}

#[test]
fn sandbox_keys_are_told_apart() {
    assert!(is_sandbox_key("sbawabc123"));
    assert!(!is_sandbox_key("awabc123"));
}

#[test]
fn pieces_follow_tiktok_rules() {
    assert_eq!(chunk_plan(1), (1, 1));
    assert_eq!(chunk_plan(64_000_000), (64_000_000, 1));
    let size = 64_000_001;
    let (chunk, count) = chunk_plan(size);
    assert_eq!((chunk, count), (10_000_000, 6));
    assert_eq!(chunk_range(size, chunk, count, 0), (0, 9_999_999));
    assert_eq!(chunk_range(size, chunk, count, 5), (50_000_000, 64_000_000));
    // The last piece stays under 128 MB, every other is 10 MB, and they cover the whole file.
    for size in [64_000_001u64, 99_999_999, 4_000_000_000] {
        let (chunk, count) = chunk_plan(size);
        let mut next = 0;
        for i in 0..count {
            let (a, b) = chunk_range(size, chunk, count, i);
            assert_eq!(a, next);
            assert!(b - a + 1 >= 5_000_000 && b - a + 1 < 128_000_000);
            next = b + 1;
        }
        assert_eq!(next, size);
        assert!(count <= 1000);
    }
}

#[test]
fn only_videos_tiktok_takes() {
    assert_eq!(video_mime("a.MP4"), Some("video/mp4"));
    assert_eq!(video_mime("a.mov"), Some("video/quicktime"));
    assert_eq!(video_mime("a.webm"), Some("video/webm"));
    assert_eq!(video_mime("a.mkv"), None);
    assert_eq!(video_mime("semnome"), None);
}

#[test]
fn upload_addresses_must_be_tiktok() {
    let api = Api { http: crate::net::builder().build().unwrap(), base: API_BASE.into() };
    assert!(api.check_upload_url("https://open-upload.tiktokapis.com/video/?upload_id=1&upload_token=x").is_ok());
    assert!(api.check_upload_url("http://open-upload.tiktokapis.com/video/").is_err());
    assert!(api.check_upload_url("https://tiktokapis.com.evil.net/video/").is_err());
    assert!(api.check_upload_url("https://x.tiktokapis.com@evil.net/video/").is_err());
    assert!(api.check_upload_url("https://eviltiktokapis.com/").is_err());
}

#[test]
fn profile_photos_only_from_tiktok() {
    assert!(is_tiktok_image("https://p16-sign-va.tiktokcdn.com/tos-maliva-avt-0068/abc~c5_168x168.jpeg?x=1"));
    assert!(is_tiktok_image("https://p19-common-sign.tiktokcdn-eu.com/a.webp"));
    assert!(!is_tiktok_image("http://p16-sign-va.tiktokcdn.com/a.jpeg"));
    assert!(!is_tiktok_image("https://tiktokcdn.com.evil.net/a.jpeg"));
    assert!(!is_tiktok_image("https://a.tiktokcdn.com@evil.net/a.jpeg"));
}

#[test]
fn the_session_knows_what_was_granted() {
    let mut s = Session {
        access_token: "a".into(),
        refresh_token: "r".into(),
        open_id: "o".into(),
        scope: "user.info.basic,video.upload".into(),
        expires_at: 0,
        refresh_expires_at: 0,
        display_name: String::new(),
        avatar_url: String::new(),
    };
    assert!(s.can_upload());
    s.scope = "user.info.basic".into();
    assert!(!s.can_upload());
    // Stored sessions from before a field existed still load.
    let old: Session = serde_json::from_str(r#"{"access_token":"a","refresh_token":"r","open_id":"o","scope":"video.upload","expires_at":1,"refresh_expires_at":2}"#).unwrap();
    assert_eq!(old.display_name, "");
}

// ─── A stand-in for TikTok's servers ────────────────────────────────────────

#[derive(Debug, Clone)]
struct Seen {
    method: String,
    path: String,
    headers: String,
    body: Vec<u8>,
}

type Reply = Box<dyn Fn(&Seen) -> (u16, String) + Send + Sync>;

async fn server(reply: Reply) -> (String, Arc<Mutex<Vec<Seen>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let seen = Arc::new(Mutex::new(Vec::new()));
    let log = seen.clone();
    let reply = Arc::new(reply);
    tokio::spawn(async move {
        loop {
            let Ok((mut s, _)) = listener.accept().await else { return };
            let log = log.clone();
            let reply = reply.clone();
            tokio::spawn(async move {
                loop {
                    let mut buf = Vec::new();
                    let mut byte = [0u8; 1];
                    while !buf.ends_with(b"\r\n\r\n") {
                        match s.read(&mut byte).await {
                            Ok(1) => buf.push(byte[0]),
                            _ => return,
                        }
                    }
                    let head = String::from_utf8_lossy(&buf).into_owned();
                    let mut line = head.lines().next().unwrap_or("").split_whitespace();
                    let method = line.next().unwrap_or("").to_string();
                    let path = line.next().unwrap_or("").to_string();
                    let len = head
                        .lines()
                        .find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse::<usize>().unwrap_or(0)))
                        .unwrap_or(0);
                    let mut body = vec![0u8; len];
                    if s.read_exact(&mut body).await.is_err() {
                        return;
                    }
                    let seen = Seen { method, path, headers: head.to_ascii_lowercase(), body };
                    let (status, text) = reply(&seen);
                    log.lock().unwrap().push(seen);
                    let out = format!("HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{text}", text.len());
                    if s.write_all(out.as_bytes()).await.is_err() {
                        return;
                    }
                }
            });
        }
    });
    (base, seen)
}

fn api(base: &str) -> Api {
    Api { http: crate::net::builder().build().unwrap(), base: base.into() }
}

#[tokio::test(flavor = "current_thread")]
async fn a_small_video_goes_in_one_piece_to_the_inbox() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("Corte final.mp4");
    std::fs::write(&file, vec![7u8; 1234]).unwrap();
    let base_cell: Arc<Mutex<String>> = Arc::default();
    let cell = base_cell.clone();
    let (base, seen) = server(Box::new(move |r: &Seen| match (r.method.as_str(), r.path.as_str()) {
        ("POST", "/v2/post/publish/inbox/video/init/") => (
            200,
            format!(r#"{{"data":{{"publish_id":"v_inbox_file~v2.1","upload_url":"{}/upload/?id=9"}},"error":{{"code":"ok","message":""}}}}"#, cell.lock().unwrap()),
        ),
        ("PUT", "/upload/?id=9") => (201, String::new()),
        ("POST", "/v2/post/publish/status/fetch/") => (200, r#"{"data":{"status":"SEND_TO_USER_INBOX"},"error":{"code":"ok"}}"#.into()),
        _ => (404, "{}".into()),
    }))
    .await;
    *base_cell.lock().unwrap() = base.clone();
    let api = api(&base);
    let mut steps = Vec::new();
    let id = api.upload_draft("tok", &file, |a, b| steps.push((a, b))).await.unwrap();
    assert_eq!(id, "v_inbox_file~v2.1");
    assert_eq!(steps, vec![(0, 1234), (1234, 1234)]);
    assert_eq!(api.draft_state("tok", &id).await.unwrap(), DraftState::Inbox);

    let seen = seen.lock().unwrap();
    let init: serde_json::Value = serde_json::from_slice(&seen[0].body).unwrap();
    assert_eq!(init["source_info"]["source"], "FILE_UPLOAD");
    assert_eq!(init["source_info"]["video_size"], 1234);
    assert_eq!(init["source_info"]["chunk_size"], 1234);
    assert_eq!(init["source_info"]["total_chunk_count"], 1);
    assert!(seen[0].headers.contains("authorization: bearer tok"));
    assert!(seen[1].headers.contains("content-range: bytes 0-1233/1234"));
    assert!(seen[1].headers.contains("content-type: video/mp4"));
    assert_eq!(seen[1].body.len(), 1234);
    let status: serde_json::Value = serde_json::from_slice(&seen[2].body).unwrap();
    assert_eq!(status["publish_id"], "v_inbox_file~v2.1");
}

#[tokio::test(flavor = "current_thread")]
async fn tiktok_refusals_become_plain_messages() {
    let (base, _) = server(Box::new(|r: &Seen| match r.path.as_str() {
        "/v2/post/publish/inbox/video/init/" => (
            403,
            r#"{"data":{},"error":{"code":"spam_risk_too_many_pending_share","message":"too many"}}"#.into(),
        ),
        "/v2/user/info/?fields=open_id,avatar_url,display_name" => (401, r#"{"data":{},"error":{"code":"access_token_invalid","message":""}}"#.into()),
        "/v2/post/publish/status/fetch/" => (200, r#"{"data":{"status":"FAILED","fail_reason":"frame_rate_check_failed"},"error":{"code":"ok"}}"#.into()),
        _ => (500, "oops".into()),
    }))
    .await;
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("a.mov");
    std::fs::write(&file, b"x").unwrap();
    let api = api(&base);
    let e = api.upload_draft("tok", &file, |_, _| {}).await.unwrap_err();
    assert!(e.message().contains("5 em 24 horas"), "{e:?}");
    assert!(matches!(api.user_info("tok").await, Err(TikTokError::Auth(_))));
    let e = api.draft_state("tok", "p").await.unwrap_err();
    assert!(e.message().contains("23 a 60 fps"));

    let mkv = dir.path().join("a.mkv");
    std::fs::write(&mkv, b"x").unwrap();
    assert!(api.upload_draft("tok", &mkv, |_, _| {}).await.unwrap_err().message().contains("MP4, MOV ou WebM"));
    assert!(api.upload_draft("tok", &dir.path().join("sumiu.mp4"), |_, _| {}).await.unwrap_err().message().contains("não foi encontrado"));
}

#[tokio::test(flavor = "current_thread")]
async fn login_and_refresh_keep_the_account() {
    let (base, seen) = server(Box::new(|r: &Seen| {
        let body = String::from_utf8_lossy(&r.body).into_owned();
        if body.contains("grant_type=authorization_code") {
            (200, r#"{"access_token":"act.1","expires_in":86400,"open_id":"o-1","refresh_expires_in":31536000,"refresh_token":"rft.1","scope":"user.info.basic,video.upload","token_type":"Bearer"}"#.into())
        } else if body.contains("refresh_token=rft.1") {
            (200, r#"{"access_token":"act.2","expires_in":86400,"open_id":"o-1","refresh_expires_in":31536000,"refresh_token":"rft.2","scope":"user.info.basic,video.upload"}"#.into())
        } else {
            (200, r#"{"error":"invalid_grant","error_description":"Refresh token is invalid or expired.","log_id":"x"}"#.into())
        }
    }))
    .await;
    let api = api(&base);
    let s = api.exchange("C*1!", "ver", "http://localhost:47615/callback", 1_000).await.unwrap();
    assert_eq!((s.access_token.as_str(), s.refresh_token.as_str(), s.open_id.as_str()), ("act.1", "rft.1", "o-1"));
    assert_eq!(s.expires_at, 1_000 + 86_400_000);
    let mut named = s.clone();
    named.display_name = "Carla".into();
    let r = api.refresh(&named, 2_000).await.unwrap();
    assert_eq!((r.access_token.as_str(), r.refresh_token.as_str(), r.display_name.as_str()), ("act.2", "rft.2", "Carla"));
    assert!(matches!(api.refresh(&r, 3_000).await, Err(TikTokError::Auth(_))));

    let seen = seen.lock().unwrap();
    let first = String::from_utf8_lossy(&seen[0].body).into_owned();
    assert!(first.contains("code=C%2A1%21"));
    assert!(first.contains("code_verifier=ver"));
    assert!(first.contains("redirect_uri=http%3A%2F%2Flocalhost%3A47615%2Fcallback"));
    assert!(seen[0].path == "/v2/oauth/token/" && seen[0].headers.contains("application/x-www-form-urlencoded"));
}

#[tokio::test(flavor = "current_thread")]
async fn large_videos_go_in_pieces_and_a_lost_piece_is_sent_again() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("longo.webm");
    let size = 64_000_001u64;
    std::fs::File::create(&file).unwrap().set_len(size).unwrap();
    let failed_once = Arc::new(Mutex::new(false));
    let flag = failed_once.clone();
    let base_cell: Arc<Mutex<String>> = Arc::default();
    let cell = base_cell.clone();
    let (base, seen) = server(Box::new(move |r: &Seen| match r.method.as_str() {
        "POST" => (200, format!(r#"{{"data":{{"publish_id":"p","upload_url":"{}/up"}},"error":{{"code":"ok"}}}}"#, cell.lock().unwrap())),
        _ if r.headers.contains("content-range: bytes 10000000-") && !*flag.lock().unwrap() => {
            *flag.lock().unwrap() = true;
            (502, String::new())
        }
        _ if r.headers.contains(&format!("-{}/{}", 64_000_000, 64_000_001)) => (201, String::new()),
        _ => (206, String::new()),
    }))
    .await;
    *base_cell.lock().unwrap() = base.clone();
    let mut last = (0, 0);
    api(&base).upload_draft("tok", &file, |a, b| last = (a, b)).await.unwrap();
    assert_eq!(last, (size, size));
    let seen = seen.lock().unwrap();
    let puts: Vec<_> = seen.iter().filter(|s| s.method == "PUT").collect();
    assert_eq!(puts.len(), 7, "six pieces, one sent twice");
    assert!(puts.iter().all(|p| p.headers.contains("content-type: video/webm")));
    assert_eq!(puts.last().unwrap().body.len(), 14_000_001);
    let init: serde_json::Value = serde_json::from_slice(&seen[0].body).unwrap();
    assert_eq!(init["source_info"]["total_chunk_count"], 6);
}
