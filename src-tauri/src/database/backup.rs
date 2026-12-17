//! Backups are complete, consistent SQLite copies produced with `VACUUM INTO`
//! (safe while the database is open, unlike copying the file).
//!
//! File name format (UTC, millisecond precision):
//! `creatordoc_2026-12-16_14-30-05-123_manual.sqlite3`.
//! The files describe themselves, so restoring an older backup never loses the
//! list of newer ones.

use std::fs;
use std::path::{Path, PathBuf};

use chrono::{NaiveDateTime, TimeZone, Utc};
use rusqlite::{Connection, OpenFlags, MAIN_DB};
use serde::Serialize;

use super::migrations;
use crate::error::{AppError, AppResult};

const PREFIX: &str = "creatordoc_";
const EXT: &str = "sqlite3";
const TS_FORMAT: &str = "%Y-%m-%d_%H-%M-%S";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum BackupKind {
    Manual,
    Auto,
    PreMigration,
    PreRestore,
}

impl BackupKind {
    fn as_str(self) -> &'static str {
        match self {
            BackupKind::Manual => "manual",
            BackupKind::Auto => "auto",
            BackupKind::PreMigration => "pre_migration",
            BackupKind::PreRestore => "pre_restore",
        }
    }
    /// How many files of this kind are kept. Manual backups are never pruned.
    pub fn retention(self) -> Option<usize> {
        match self {
            BackupKind::Manual => None,
            BackupKind::Auto => Some(10),
            BackupKind::PreMigration | BackupKind::PreRestore => Some(5),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub file_name: String,
    pub path: String,
    pub kind: BackupKind,
    pub created_at: i64,
    pub size_bytes: u64,
    /// What the backup holds, so people can tell backups apart before restoring.
    pub summary: Option<BackupSummary>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupSummary {
    pub ideas: i64,
    pub contents: i64,
    pub activities: i64,
}

/// Counts live rows in a backup, read-only. None if the file can't be read.
fn summarize(path: &Path) -> Option<BackupSummary> {
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX).ok()?;
    let count = |table: &str| -> Option<i64> {
        conn.query_row(&format!("SELECT COUNT(*) FROM {table} WHERE deleted_at IS NULL"), [], |r| r.get(0)).ok()
    };
    Some(BackupSummary { ideas: count("ideas")?, contents: count("content_items")?, activities: count("activities")? })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyReport {
    pub ok: bool,
    pub schema_version: i64,
    pub message: String,
}

/// Parses "YYYY-MM-DD_HH-MM-SS" with an optional "-mmm" millisecond suffix.
fn parse_ts(ts: &str) -> Option<i64> {
    let (base, millis) = match ts.len() {
        19 => (ts, 0),
        23 if ts.as_bytes()[19] == b'-' => (ts.get(..19)?, ts.get(20..)?.parse::<i64>().ok()?),
        _ => return None,
    };
    let n = NaiveDateTime::parse_from_str(base, TS_FORMAT).ok()?;
    Some(Utc.from_utc_datetime(&n).timestamp_millis() + millis)
}

fn info_for(path: &Path) -> Option<BackupInfo> {
    let file_name = path.file_name()?.to_str()?.to_string();
    let stem = file_name.strip_prefix(PREFIX)?.strip_suffix(&format!(".{EXT}"))?;
    // stem: "<timestamp>[-n]_<kind>"; the kind itself may contain '_' (pre_restore).
    let (ts_part, kind) = [BackupKind::PreMigration, BackupKind::PreRestore, BackupKind::Manual, BackupKind::Auto]
        .into_iter()
        .find_map(|k| stem.strip_suffix(&format!("_{}", k.as_str())).map(|ts| (ts, k)))?;
    let ts_clean = ts_part.split('~').next().unwrap_or(ts_part);
    let meta = fs::metadata(path).ok()?;
    let created_at = parse_ts(ts_clean)
        .or_else(|| {
            meta.modified().ok().and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64)
        })?;
    Some(BackupInfo {
        file_name,
        path: path.to_string_lossy().into_owned(),
        kind,
        created_at,
        size_bytes: meta.len(),
        summary: summarize(path),
    })
}

/// Lists backups found in `dir`, newest first.
pub fn list(dir: &Path) -> AppResult<Vec<BackupInfo>> {
    if !dir.exists() {
        return Ok(vec![]);
    }
    let mut out: Vec<BackupInfo> = fs::read_dir(dir)?.filter_map(|e| e.ok()).filter_map(|e| info_for(&e.path())).collect();
    out.sort_by(|a, b| b.created_at.cmp(&a.created_at).then(b.file_name.cmp(&a.file_name)));
    Ok(out)
}

fn unique_path(dir: &Path, kind: BackupKind) -> PathBuf {
    let now = Utc::now();
    let ts = format!("{}-{:03}", now.format(TS_FORMAT), now.timestamp_subsec_millis());
    let mut candidate = dir.join(format!("{PREFIX}{ts}_{}.{EXT}", kind.as_str()));
    let mut n = 1;
    while candidate.exists() {
        candidate = dir.join(format!("{PREFIX}{ts}~{n}_{}.{EXT}", kind.as_str()));
        n += 1;
    }
    candidate
}

/// Writes a consistent copy of the open database and verifies it.
pub fn create(conn: &Connection, dir: &Path, kind: BackupKind) -> AppResult<BackupInfo> {
    fs::create_dir_all(dir)?;
    let path = unique_path(dir, kind);
    conn.execute("VACUUM INTO ?1", [path.to_string_lossy().as_ref()])?;
    let report = verify(&path)?;
    if !report.ok {
        let _ = fs::remove_file(&path);
        return Err(AppError::InvalidBackup(format!("a cópia gerada não passou na verificação: {}", report.message)));
    }
    prune(dir, kind, &path)?;
    info_for(&path).ok_or_else(|| AppError::Other("backup criado, mas não foi possível lê-lo".into()))
}

/// Opens a backup read-only and runs SQLite's full integrity check.
pub fn verify(path: &Path) -> AppResult<VerifyReport> {
    if !path.is_file() {
        return Err(AppError::InvalidBackup("arquivo não encontrado".into()));
    }
    let conn = match Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX) {
        Ok(c) => c,
        Err(e) => return Ok(VerifyReport { ok: false, schema_version: 0, message: e.to_string() }),
    };
    let integrity: Result<String, _> = conn.query_row("PRAGMA integrity_check", [], |r| r.get(0));
    let integrity = match integrity {
        Ok(s) => s,
        Err(e) => return Ok(VerifyReport { ok: false, schema_version: 0, message: format!("não é um banco válido: {e}") }),
    };
    if integrity != "ok" {
        return Ok(VerifyReport { ok: false, schema_version: 0, message: integrity });
    }
    let schema_version: Result<Option<i64>, _> =
        conn.query_row("SELECT MAX(version) FROM app_migrations", [], |r| r.get(0));
    match schema_version {
        Ok(Some(v)) => Ok(VerifyReport { ok: true, schema_version: v, message: "ok".into() }),
        _ => Ok(VerifyReport { ok: false, schema_version: 0, message: "o arquivo não é um banco do CreatorDoc".into() }),
    }
}

/// Keeps the newest `retention()` files of `kind`. The file just written is
/// never a candidate, whatever the clock or file names say.
fn prune(dir: &Path, kind: BackupKind, just_written: &Path) -> AppResult<()> {
    let Some(keep) = kind.retention() else { return Ok(()) };
    let just_written = just_written.to_string_lossy();
    let all = list(dir)?;
    let others = all.iter().filter(|b| b.kind == kind && b.path != just_written);
    for old in others.skip(keep.saturating_sub(1)) {
        if let Err(e) = fs::remove_file(&old.path) {
            log::warn!("could not prune backup {}: {e}", old.file_name);
        }
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreReport {
    pub restored_from: String,
    pub safety_backup: Option<BackupInfo>,
    pub migrations_applied: usize,
}

fn check_restorable(src: &Path) -> AppResult<()> {
    let report = verify(src)?;
    if !report.ok {
        return Err(AppError::InvalidBackup(report.message));
    }
    if report.schema_version > migrations::latest_version() {
        return Err(AppError::InvalidBackup(
            "este backup foi criado por uma versão mais nova do CreatorDoc; atualize o aplicativo".into(),
        ));
    }
    Ok(())
}

/// Replaces the open database's content with `src`. A `pre_restore` backup of the
/// current data is made first, so a restore can always be undone.
pub fn restore(conn: &mut Connection, dir: &Path, src: &Path) -> AppResult<RestoreReport> {
    check_restorable(src)?;
    let safety = create(conn, dir, BackupKind::PreRestore)?;
    conn.restore(MAIN_DB, src, None::<fn(rusqlite::backup::Progress)>)?;
    let applied = migrations::apply_pending(conn)?;
    Ok(RestoreReport {
        restored_from: src.to_string_lossy().into_owned(),
        safety_backup: Some(safety),
        migrations_applied: applied,
    })
}

/// Recovery path when the database file cannot be opened at all: the damaged
/// file is kept aside (never deleted) and the backup is copied in its place.
pub fn restore_over_file(db_path: &Path, src: &Path) -> AppResult<PathBuf> {
    check_restorable(src)?;
    let stamp = Utc::now().format(TS_FORMAT);
    let aside = db_path.with_extension(format!("damaged-{stamp}.{EXT}"));
    if db_path.exists() {
        fs::rename(db_path, &aside)?;
    }
    for suffix in ["-wal", "-shm"] {
        let side = PathBuf::from(format!("{}{suffix}", db_path.to_string_lossy()));
        if side.exists() {
            let _ = fs::rename(&side, PathBuf::from(format!("{}{suffix}", aside.to_string_lossy())));
        }
    }
    fs::copy(src, db_path)?;
    Ok(aside)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::params;

    fn db(dir: &Path) -> Connection {
        let mut c = Connection::open(dir.join("main.sqlite3")).unwrap();
        c.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;").unwrap();
        migrations::apply_pending(&mut c).unwrap();
        c
    }

    fn add_idea(c: &Connection, id: &str, title: &str) {
        c.execute(
            "INSERT INTO ideas (id, title, created_at, updated_at) VALUES (?1, ?2, 1, 1)",
            params![id, title],
        )
        .unwrap();
    }

    fn count(c: &Connection) -> i64 {
        c.query_row("SELECT COUNT(*) FROM ideas", [], |r| r.get(0)).unwrap()
    }

    #[test]
    fn backup_then_restore_round_trip() {
        let tmp = tempfile::tempdir().unwrap();
        let backups = tmp.path().join("backups");
        let mut c = db(tmp.path());
        add_idea(&c, "1", "Primeira");

        let b = create(&c, &backups, BackupKind::Manual).unwrap();
        assert_eq!(b.kind, BackupKind::Manual);
        assert_eq!(b.summary, Some(BackupSummary { ideas: 1, contents: 0, activities: 0 }));
        assert!(verify(Path::new(&b.path)).unwrap().ok);

        add_idea(&c, "2", "Segunda");
        assert_eq!(count(&c), 2);

        let report = restore(&mut c, &backups, Path::new(&b.path)).unwrap();
        assert_eq!(count(&c), 1, "restore brings back the backed-up state");
        let safety = report.safety_backup.unwrap();
        assert_eq!(safety.kind, BackupKind::PreRestore);

        // The pre-restore safety copy holds the state we just replaced.
        restore(&mut c, &backups, Path::new(&safety.path)).unwrap();
        assert_eq!(count(&c), 2);

        let listed = list(&backups).unwrap();
        assert!(listed.len() >= 3);
        assert!(listed.windows(2).all(|w| w[0].created_at >= w[1].created_at));
    }

    #[test]
    fn rejects_files_that_are_not_creatordoc_databases() {
        let tmp = tempfile::tempdir().unwrap();
        let garbage = tmp.path().join("creatordoc_2026-01-01_00-00-00_manual.sqlite3");
        fs::write(&garbage, b"this is not sqlite").unwrap();
        assert!(!verify(&garbage).unwrap().ok);

        let foreign = tmp.path().join("other.sqlite3");
        Connection::open(&foreign).unwrap().execute_batch("CREATE TABLE t (x);").unwrap();
        assert!(!verify(&foreign).unwrap().ok);

        let mut c = db(tmp.path());
        assert!(matches!(restore(&mut c, tmp.path(), &garbage), Err(AppError::InvalidBackup(_))));
    }

    #[test]
    fn auto_backups_are_pruned_manual_are_kept() {
        let tmp = tempfile::tempdir().unwrap();
        let backups = tmp.path().join("backups");
        let c = db(tmp.path());
        for _ in 0..12 {
            create(&c, &backups, BackupKind::Auto).unwrap();
        }
        for _ in 0..3 {
            create(&c, &backups, BackupKind::Manual).unwrap();
        }
        let all = list(&backups).unwrap();
        assert_eq!(all.iter().filter(|b| b.kind == BackupKind::Auto).count(), 10);
        assert_eq!(all.iter().filter(|b| b.kind == BackupKind::Manual).count(), 3);
    }

    #[test]
    fn recovers_a_damaged_database_file() {
        let tmp = tempfile::tempdir().unwrap();
        let backups = tmp.path().join("backups");
        let good = {
            let c = db(tmp.path());
            add_idea(&c, "1", "Salva");
            create(&c, &backups, BackupKind::Manual).unwrap()
        };
        let damaged = tmp.path().join("broken.sqlite3");
        fs::write(&damaged, vec![0u8; 4096]).unwrap();
        let aside = restore_over_file(&damaged, Path::new(&good.path)).unwrap();
        assert!(aside.exists(), "damaged file is kept, never deleted");
        let c = Connection::open(&damaged).unwrap();
        assert_eq!(count(&c), 1);
    }

    #[test]
    fn parses_kinds_with_underscores() {
        let tmp = tempfile::tempdir().unwrap();
        for name in [
            "creatordoc_2026-12-16_14-30-05_pre_restore.sqlite3",
            "creatordoc_2026-12-16_14-30-05-123~2_pre_migration.sqlite3",
        ] {
            let p = tmp.path().join(name);
            fs::write(&p, b"x").unwrap();
            let info = info_for(&p).unwrap();
            assert!(matches!(info.kind, BackupKind::PreRestore | BackupKind::PreMigration));
            assert!(info.created_at > 1_765_000_000_000);
        }
    }
}
