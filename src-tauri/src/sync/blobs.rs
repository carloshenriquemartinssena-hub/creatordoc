//! Files carried between the user's devices through their own Google Drive
//! (0.16, optional, off until the person turns it on in Configurações →
//! Sincronização). The rows already travel; this carries the file itself: a
//! video imported on the phone shows up on the computer, and the other way.
//!
//!   * Only files the person linked in the app: Asset Manager, a content's
//!     video, a publication's file, a slide's image. Up to 500 MB each.
//!   * Each file goes once, as `imx1-f-<sha256>` in the app's hidden folder; a
//!     `file_copies` row (synced) says which path it stands for.
//!   * Another device downloads it where the person can find it (Documentos/
//!     IMUNIXX on the computer, Download/IMUNIXX on the phone) and remembers the
//!     copy in `sync_files` (local), so screens that look for the original path
//!     find the copy (`resolve`).
//!   * A file the person stops using leaves Drive (the uploader removes it);
//!     copies already downloaded are never deleted.

use std::collections::{BTreeMap, BTreeSet};
use std::io::Read;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use sha2::{Digest, Sha256};

use super::remote::{Remote, SyncError};
use crate::database::Database;
use crate::error::AppResult;

/// Larger files stay on the device that has them.
pub const MAX_FILE: u64 = 500 * 1024 * 1024;
pub const BLOB_PREFIX: &str = "imx1-f-";

/// Where the files of the person can be found on one device.
#[allow(async_fn_in_trait)]
pub trait FileAccess {
    /// The file at `path` as something readable from disk, if it is on this
    /// device (a phone's content address is copied to a temporary file).
    async fn readable(&self, path: &str) -> Option<Readable>;
    /// Whether `path` (an original or a copy) is on this device.
    async fn present(&self, path: &str) -> bool;
    /// A folder for files being downloaded.
    fn temp_dir(&self) -> PathBuf;
    /// Keeps a downloaded file where the person can find it; returns its address.
    async fn keep(&self, tmp: &Path, name: &str) -> Result<String, String>;
}

pub struct Readable {
    pub path: PathBuf,
    pub size: u64,
    /// A temporary copy, deleted after use.
    pub temporary: bool,
}

#[derive(Debug, Default, Clone, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FilesReport {
    pub at: i64,
    pub uploaded: usize,
    pub downloaded: usize,
    /// Files over 500 MB, or not available yet: they stay where they are.
    pub skipped: usize,
    /// Files no longer used that left Drive.
    pub removed: usize,
    pub error: Option<String>,
}

/// The name a path shows (a phone's address carries it after `#`).
pub fn display_name(path: &str) -> String {
    if path.starts_with("content://") {
        let name = path.split_once('#').map(|(_, n)| n).unwrap_or("");
        let decoded = percent_decode(name);
        return if decoded.trim().is_empty() { "arquivo".into() } else { decoded };
    }
    path.rsplit(['/', '\\']).find(|s| !s.is_empty()).unwrap_or("arquivo").to_string()
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// A name safe on every system, keeping the extension.
pub fn safe_name(name: &str) -> String {
    let clean: String = name
        .chars()
        .map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { '_' } else { c })
        .collect::<String>()
        .trim()
        .trim_matches('.')
        .chars()
        .take(120)
        .collect();
    if clean.is_empty() {
        "arquivo".into()
    } else {
        clean
    }
}

pub fn sha256_file(path: &Path) -> std::io::Result<String> {
    let mut f = std::fs::File::open(path)?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1024 * 1024];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

/// A UUIDv7 (time-ordered) id, like the app's other rows.
fn uuid7(now: i64, seed: &str) -> String {
    let mut h = Sha256::new();
    h.update(seed.as_bytes());
    h.update(now.to_le_bytes());
    h.update(std::process::id().to_le_bytes());
    h.update(format!("{:?}", std::time::SystemTime::now()).as_bytes());
    let r = h.finalize();
    let ms = (now as u64) & 0xFFFF_FFFF_FFFF;
    let a = format!("{ms:012x}");
    let rand: String = r.iter().take(10).map(|b| format!("{b:02x}")).collect();
    let variant = ["8", "9", "a", "b"][(r[10] & 3) as usize];
    format!("{}-{}-7{}-{}{}-{}", &a[..8], &a[8..], &rand[..3], variant, &rand[3..6], &rand[6..18])
}

/// Paths of files the person linked in the app, each once.
fn linked_paths(c: &Connection) -> AppResult<BTreeSet<String>> {
    let sql = "SELECT path FROM assets WHERE deleted_at IS NULL
               UNION SELECT file_path FROM content_items WHERE deleted_at IS NULL AND file_path IS NOT NULL
               UNION SELECT file_path FROM publications WHERE deleted_at IS NULL AND file_path IS NOT NULL
               UNION SELECT image_path FROM carousel_slides WHERE deleted_at IS NULL AND image_path IS NOT NULL";
    let rows: Vec<String> = c.prepare(sql)?.query_map([], |r| r.get(0))?.collect::<Result<_, _>>()?;
    Ok(rows.into_iter().map(|p| p.trim().to_string()).filter(|p| !p.is_empty()).collect())
}

#[derive(Debug, Clone)]
struct Copy {
    id: String,
    path: String,
    name: String,
    size: u64,
    sha: String,
    uploader: String,
}

fn copies(c: &Connection) -> AppResult<Vec<Copy>> {
    let rows = c
        .prepare("SELECT id, path, name, size_bytes, sha256, uploader FROM file_copies WHERE deleted_at IS NULL")?
        .query_map([], |r| {
            Ok(Copy {
                id: r.get(0)?,
                path: r.get(1)?,
                name: r.get(2)?,
                size: r.get::<_, i64>(3)?.max(0) as u64,
                sha: r.get(4)?,
                uploader: r.get(5)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

fn local_copies(c: &Connection) -> AppResult<BTreeMap<String, String>> {
    let rows: Vec<(String, String)> =
        c.prepare("SELECT path, local_path FROM sync_files")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<_, _>>()?;
    Ok(rows.into_iter().collect())
}

/// This device's copy of a file that came from another device, if any.
pub fn local_copy(c: &Connection, path: &str) -> AppResult<Option<String>> {
    Ok(c.query_row("SELECT local_path FROM sync_files WHERE path = ?1", [path], |r| r.get(0)).optional()?)
}

/// One pass: send the files only this device has, fetch the ones it lacks,
/// and take out of Drive the files this device sent that are no longer used.
pub async fn files_round<R: Remote, F: FileAccess>(db: &Database, remote: &R, fa: &F, me: &str, now: i64) -> Result<FilesReport, SyncError> {
    let mut report = FilesReport { at: now, ..Default::default() };
    let (linked, list, mine) = db.with(|c| Ok((linked_paths(c)?, copies(c)?, local_copies(c)?)))?;
    let mut blobs: BTreeMap<String, String> = remote
        .list()
        .await?
        .into_iter()
        .filter_map(|f| f.name.strip_prefix(BLOB_PREFIX).map(|sha| (sha.to_string(), f.id.clone())))
        .collect();
    let known: BTreeSet<&str> = list.iter().map(|c| c.path.as_str()).collect();

    // ── Send ────────────────────────────────────────────────────────────────
    for path in linked.iter().filter(|p| !known.contains(p.as_str())) {
        let Some(r) = fa.readable(path).await else { continue };
        let done = async {
            if r.size == 0 || r.size > MAX_FILE {
                return Ok::<bool, SyncError>(false);
            }
            let sha = sha256_file(&r.path).map_err(|e| SyncError::Other(format!("o arquivo não pôde ser lido: {e}")))?;
            if !blobs.contains_key(&sha) {
                let id = remote.upload_path(&format!("{BLOB_PREFIX}{sha}"), &r.path, r.size).await?;
                blobs.insert(sha.clone(), id);
            }
            let name = display_name(path);
            db.with(|c| {
                c.execute(
                    "INSERT INTO file_copies (id, path, name, size_bytes, sha256, uploader, created_at, updated_at, device_id)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, ?6)",
                    params![uuid7(now, path), path, name, r.size as i64, sha, me, now],
                )?;
                Ok(())
            })?;
            Ok(true)
        }
        .await;
        if r.temporary {
            let _ = std::fs::remove_file(&r.path);
        }
        match done {
            Ok(true) => report.uploaded += 1,
            Ok(false) => report.skipped += 1,
            Err(e @ (SyncError::Auth(_) | SyncError::Offline(_))) => return Err(e),
            Err(e) => {
                report.skipped += 1;
                report.error = Some(e.message().to_string());
            }
        }
    }

    // ── Receive ─────────────────────────────────────────────────────────────
    for copy in list.iter().filter(|c| c.uploader != me) {
        if fa.present(&copy.path).await {
            continue;
        }
        if let Some(local) = mine.get(&copy.path) {
            if fa.present(local).await {
                continue;
            }
        }
        let Some(blob) = blobs.get(&copy.sha).cloned() else {
            report.skipped += 1;
            continue;
        };
        if copy.size > MAX_FILE {
            report.skipped += 1;
            continue;
        }
        let dir = fa.temp_dir();
        let _ = std::fs::create_dir_all(&dir);
        let tmp = dir.join(format!("{}.part", copy.sha));
        let got = async {
            remote.download_to(&blob, copy.size, &tmp).await?;
            let sha = sha256_file(&tmp).map_err(|e| SyncError::Other(e.to_string()))?;
            if sha != copy.sha {
                return Err(SyncError::Other(format!("{} chegou incompleto; tenta de novo depois", copy.name)));
            }
            let local = fa.keep(&tmp, &copy.name).await.map_err(SyncError::Other)?;
            db.with(|c| {
                c.execute(
                    "INSERT INTO sync_files (path, local_path, sha256, created_at) VALUES (?1, ?2, ?3, ?4)
                     ON CONFLICT(path) DO UPDATE SET local_path = excluded.local_path, sha256 = excluded.sha256",
                    params![copy.path, local, copy.sha, now],
                )?;
                Ok(())
            })?;
            Ok(())
        }
        .await;
        let _ = std::fs::remove_file(&tmp);
        match got {
            Ok(()) => report.downloaded += 1,
            Err(e @ (SyncError::Auth(_) | SyncError::Offline(_))) => return Err(e),
            Err(e) => {
                report.skipped += 1;
                report.error = Some(e.message().to_string());
            }
        }
    }

    // ── Files this device sent that are no longer used ──────────────────────
    let still: BTreeSet<&str> = list.iter().filter(|c| linked.contains(&c.path)).map(|c| c.sha.as_str()).collect();
    for copy in list.iter().filter(|c| c.uploader == me && !linked.contains(&c.path)) {
        db.with(|c| {
            c.execute(
                "UPDATE file_copies SET deleted_at = ?1, updated_at = MAX(updated_at + 1, ?1), version = version + 1, device_id = ?2 WHERE id = ?3",
                params![now, me, copy.id],
            )?;
            Ok(())
        })?;
        if !still.contains(copy.sha.as_str()) {
            if let Some(id) = blobs.remove(&copy.sha) {
                remote.delete(&id).await?;
            }
        }
        report.removed += 1;
    }
    Ok(report)
}

/// The computer: paths are files; copies go to Documentos/IMUNIXX.
pub struct DesktopFiles {
    pub keep_dir: PathBuf,
    pub temp: PathBuf,
}

impl FileAccess for DesktopFiles {
    async fn readable(&self, path: &str) -> Option<Readable> {
        if path.starts_with("content://") {
            return None;
        }
        let m = std::fs::metadata(path).ok().filter(|m| m.is_file())?;
        Some(Readable { path: PathBuf::from(path), size: m.len(), temporary: false })
    }

    async fn present(&self, path: &str) -> bool {
        !path.starts_with("content://") && Path::new(path).is_file()
    }

    fn temp_dir(&self) -> PathBuf {
        self.temp.clone()
    }

    async fn keep(&self, tmp: &Path, name: &str) -> Result<String, String> {
        std::fs::create_dir_all(&self.keep_dir).map_err(|e| e.to_string())?;
        let name = safe_name(name);
        let (stem, ext) = match name.rsplit_once('.') {
            Some((s, e)) if !s.is_empty() => (s.to_string(), format!(".{e}")),
            _ => (name.clone(), String::new()),
        };
        let mut target = self.keep_dir.join(&name);
        let mut n = 2;
        while target.exists() {
            target = self.keep_dir.join(format!("{stem} ({n}){ext}"));
            n += 1;
        }
        if std::fs::rename(tmp, &target).is_err() {
            std::fs::copy(tmp, &target).map_err(|e| e.to_string())?;
        }
        Ok(target.to_string_lossy().into_owned())
    }
}

#[cfg(test)]
mod tests {
    use super::super::remote::memory::MemoryRemote;
    use super::*;
    use crate::database::Paths;

    fn device(dir: &tempfile::TempDir, id: &str) -> Database {
        let db = Database::open(Paths::new(dir.path().join(id)));
        db.with(|c| {
            c.execute("INSERT INTO sync_metadata (key, value) VALUES ('device_id', ?1)", [id])?;
            Ok(())
        })
        .unwrap();
        db
    }

    fn block<F: std::future::Future>(f: F) -> F::Output {
        tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(f)
    }

    fn files(dir: &tempfile::TempDir, id: &str) -> DesktopFiles {
        DesktopFiles { keep_dir: dir.path().join(format!("{id}-kept")), temp: dir.path().join(format!("{id}-tmp")) }
    }

    /// Copies the synced rows of `from` into `to`, as a sync round would.
    fn carry(from: &Database, to: &Database, to_id: &str) {
        use super::super::engine;
        let rows = from.with(|c| {
            let s = engine::Schema::load(c)?;
            let out = engine::outgoing(c, &s, 10_000)?;
            engine::mark_sent(c, &out.marks, 1)?;
            Ok(out.rows)
        })
        .unwrap();
        to.with(|c| {
            let s = engine::Schema::load(c)?;
            engine::apply(c, &s, to_id, rows, 2)?;
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn a_video_imported_on_one_device_arrives_on_the_other() {
        let dir = tempfile::tempdir().unwrap();
        let (pc, phone) = (device(&dir, "pc"), device(&dir, "phone"));
        let video = dir.path().join("Receita de pão.mp4");
        std::fs::write(&video, b"not really a video, but bytes all the same").unwrap();
        let path = video.to_string_lossy().to_string();
        pc.with(|c| {
            c.execute(
                "INSERT INTO assets (id, name, path, kind, created_at, updated_at, device_id) VALUES ('a1', 'Receita', ?1, 'video', 1, 1, 'pc')",
                [&path],
            )?;
            Ok(())
        })
        .unwrap();
        let drive = MemoryRemote::default();
        let up = block(files_round(&pc, &drive, &files(&dir, "pc"), "pc", 10)).unwrap();
        assert_eq!(up.uploaded, 1);
        assert!(drive.names().iter().any(|n| n.starts_with(BLOB_PREFIX)));
        // The same file is not sent twice.
        assert_eq!(block(files_round(&pc, &drive, &files(&dir, "pc"), "pc", 11)).unwrap().uploaded, 0);

        carry(&pc, &phone, "phone");
        // The phone cannot see the computer's path: it downloads a copy.
        std::fs::rename(&video, dir.path().join("moved.mp4")).unwrap();
        let down = block(files_round(&phone, &drive, &files(&dir, "phone"), "phone", 20)).unwrap();
        assert_eq!(down.downloaded, 1, "{down:?}");
        let local = phone.with(|c| local_copy(c, &path)).unwrap().expect("a copy");
        assert!(local.ends_with("Receita de pão.mp4"));
        assert_eq!(std::fs::read(&local).unwrap(), b"not really a video, but bytes all the same");
        // And not again.
        assert_eq!(block(files_round(&phone, &drive, &files(&dir, "phone"), "phone", 21)).unwrap().downloaded, 0);
    }

    #[test]
    fn a_file_no_longer_used_leaves_drive_but_copies_stay() {
        let dir = tempfile::tempdir().unwrap();
        let pc = device(&dir, "pc");
        let img = dir.path().join("capa.png");
        std::fs::write(&img, b"png").unwrap();
        let path = img.to_string_lossy().to_string();
        pc.with(|c| {
            c.execute("INSERT INTO assets (id, name, path, created_at, updated_at, device_id) VALUES ('a1', 'Capa', ?1, 1, 1, 'pc')", [&path])?;
            Ok(())
        })
        .unwrap();
        let drive = MemoryRemote::default();
        block(files_round(&pc, &drive, &files(&dir, "pc"), "pc", 10)).unwrap();
        pc.with(|c| {
            c.execute("UPDATE assets SET deleted_at = 20, updated_at = 20 WHERE id = 'a1'", [])?;
            Ok(())
        })
        .unwrap();
        let r = block(files_round(&pc, &drive, &files(&dir, "pc"), "pc", 30)).unwrap();
        assert_eq!(r.removed, 1);
        assert!(!drive.names().iter().any(|n| n.starts_with(BLOB_PREFIX)));
        assert!(img.exists(), "the person's own file is never touched");
    }

    #[test]
    fn names_and_ids() {
        assert_eq!(display_name("content://media/42#Meu%20v%C3%ADdeo.mp4"), "Meu vídeo.mp4");
        assert_eq!(display_name(r"C:\Users\ana\Vídeos\pão.mp4"), "pão.mp4");
        assert_eq!(safe_name("a:b?.mp4"), "a_b_.mp4");
        let id = uuid7(1_766_000_000_000, "x");
        assert_eq!(id.len(), 36);
        assert_eq!(&id[14..15], "7");
    }
}
