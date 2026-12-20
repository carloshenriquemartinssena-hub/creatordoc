//! Owns the single SQLite connection of this installation.
//!
//! Opening never panics: if the file is damaged or was written by a newer
//! version, the app still starts in a "failed" state and the UI offers recovery
//! from a backup instead of crashing or silently creating an empty database.

pub mod backup;
pub mod migrations;
pub mod sql_bridge;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;

use crate::error::{AppError, AppResult};

pub const DB_FILE: &str = "creatordoc.sqlite3";
const DEFAULT_AUTO_BACKUP_HOURS: i64 = 24;

#[derive(Debug, Clone)]
pub struct Paths {
    pub data_dir: PathBuf,
    pub db_path: PathBuf,
    pub backups_dir: PathBuf,
}

impl Paths {
    pub fn new(data_dir: PathBuf) -> Self {
        Self { db_path: data_dir.join(DB_FILE), backups_dir: data_dir.join("backups"), data_dir }
    }
}

enum State {
    Ready(Connection),
    Failed(String),
}

pub struct Database {
    pub paths: Paths,
    state: Mutex<State>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbStatus {
    pub ready: bool,
    pub error: Option<String>,
    pub db_path: String,
    pub data_dir: String,
    pub backups_dir: String,
    pub schema_version: i64,
}

/// Case- and accent-insensitive folding used by search ("Áudio" ≈ "audio").
/// The browser/test driver registers the same function (src/services/db/fold.ts).
pub fn fold(s: &str) -> String {
    use unicode_normalization::char::is_combining_mark;
    use unicode_normalization::UnicodeNormalization;
    s.nfd().filter(|c| !is_combining_mark(*c)).collect::<String>().to_lowercase()
}

pub fn register_functions(conn: &Connection) -> AppResult<()> {
    use rusqlite::functions::FunctionFlags;
    conn.create_scalar_function(
        "fold",
        1,
        FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DETERMINISTIC,
        |ctx| Ok(ctx.get::<Option<String>>(0)?.map(|s| fold(&s))),
    )?;
    Ok(())
}

fn configure(conn: &Connection) -> AppResult<()> {
    register_functions(conn)?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = FULL;
         PRAGMA foreign_keys = ON;
         PRAGMA busy_timeout = 5000;",
    )?;
    Ok(())
}

fn open_and_migrate(paths: &Paths) -> AppResult<Connection> {
    fs::create_dir_all(&paths.data_dir)?;
    let damaged = |detail: String| {
        log::error!("database integrity problem: {detail}");
        AppError::DatabaseUnavailable(
            "o arquivo de dados está danificado ou não é um banco do IMUNIXX".into(),
        )
    };
    let mut conn = Connection::open(&paths.db_path)?;
    configure(&conn).map_err(|e| damaged(e.to_string()))?;

    let check: String =
        conn.query_row("PRAGMA quick_check", [], |r| r.get(0)).map_err(|e| damaged(e.to_string()))?;
    if check != "ok" {
        return Err(damaged(check));
    }

    let current = migrations::current_version(&conn)?;
    let pending = migrations::pending(&conn)?;
    if current > 0 && !pending.is_empty() {
        // Spec §16: automatic backup before migrating existing data.
        let b = backup::create(&conn, &paths.backups_dir, backup::BackupKind::PreMigration)?;
        log::info!("pre-migration backup written: {}", b.file_name);
    }
    migrations::apply_pending(&mut conn)?;
    if crate::sync::identity::reconcile(&conn, &paths.data_dir)? {
        log::warn!("database came from another installation: sync starts over with a new device id");
    }
    Ok(conn)
}

impl Database {
    pub fn open(paths: Paths) -> Self {
        let state = match open_and_migrate(&paths) {
            Ok(conn) => State::Ready(conn),
            Err(e) => {
                log::error!("database failed to open: {e}");
                State::Failed(e.to_string())
            }
        };
        Self { paths, state: Mutex::new(state) }
    }

    /// Runs `f` with the live connection, or reports why there is none.
    pub fn with<T>(&self, f: impl FnOnce(&mut Connection) -> AppResult<T>) -> AppResult<T> {
        let mut guard = self.state.lock().map_err(|_| AppError::Other("estado interno inconsistente".into()))?;
        match &mut *guard {
            State::Ready(conn) => f(conn),
            State::Failed(msg) => Err(AppError::DatabaseUnavailable(msg.clone())),
        }
    }

    pub fn status(&self) -> DbStatus {
        let (ready, error, schema_version) = match self.state.lock() {
            Ok(guard) => match &*guard {
                State::Ready(conn) => (true, None, migrations::current_version(conn).unwrap_or(0)),
                State::Failed(msg) => (false, Some(msg.clone()), 0),
            },
            Err(_) => (false, Some("estado interno inconsistente".into()), 0),
        };
        DbStatus {
            ready,
            error,
            db_path: self.paths.db_path.to_string_lossy().into_owned(),
            data_dir: self.paths.data_dir.to_string_lossy().into_owned(),
            backups_dir: self.paths.backups_dir.to_string_lossy().into_owned(),
            schema_version,
        }
    }

    /// Restores `src`. Works both with a healthy database (online restore with a
    /// safety copy) and with a damaged one (file replacement, damaged file kept).
    pub fn restore(&self, src: &Path) -> AppResult<backup::RestoreReport> {
        let mut guard = self.state.lock().map_err(|_| AppError::Other("estado interno inconsistente".into()))?;
        match &mut *guard {
            State::Ready(conn) => {
                let report = backup::restore(conn, &self.paths.backups_dir, src)?;
                if crate::sync::identity::reconcile(conn, &self.paths.data_dir)? {
                    log::warn!("restored database came from another installation: sync starts over");
                }
                Ok(report)
            }
            State::Failed(_) => {
                let aside = backup::restore_over_file(&self.paths.db_path, src)?;
                log::warn!("damaged database moved to {}", aside.display());
                let conn = open_and_migrate(&self.paths)?;
                *guard = State::Ready(conn);
                Ok(backup::RestoreReport {
                    restored_from: src.to_string_lossy().into_owned(),
                    safety_backup: None,
                    migrations_applied: 0,
                })
            }
        }
    }

    /// Creates an automatic backup when the newest one is older than the
    /// configured interval (`backup.autoIntervalHours`, 0 disables).
    pub fn auto_backup_if_due(&self) -> AppResult<Option<backup::BackupInfo>> {
        let dir = self.paths.backups_dir.clone();
        self.with(|conn| {
            let hours: i64 = conn
                .query_row("SELECT value FROM user_settings WHERE key = 'backup.autoIntervalHours'", [], |r| {
                    r.get::<_, String>(0)
                })
                .ok()
                .and_then(|v| v.trim().parse::<i64>().ok())
                .unwrap_or(DEFAULT_AUTO_BACKUP_HOURS);
            if hours <= 0 {
                return Ok(None);
            }
            let newest = backup::list(&dir)?
                .into_iter()
                .filter(|b| matches!(b.kind, backup::BackupKind::Auto | backup::BackupKind::Manual))
                .map(|b| b.created_at)
                .max();
            let now = chrono::Utc::now().timestamp_millis();
            if newest.is_some_and(|t| now - t < hours * 3_600_000) {
                return Ok(None);
            }
            backup::create(conn, &dir, backup::BackupKind::Auto).map(Some)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fold_ignores_case_and_accents() {
        assert_eq!(fold("ÁUDIO Ação Lisboa"), "audio acao lisboa");
        let c = Connection::open_in_memory().unwrap();
        register_functions(&c).unwrap();
        let ok: bool = c.query_row("SELECT fold('Iluminação') LIKE ?1", ["%ILUMINACAO%".to_lowercase()], |r| r.get(0)).unwrap();
        assert!(ok);
    }

    #[test]
    fn opens_creates_and_reopens_with_data_intact() {
        let tmp = tempfile::tempdir().unwrap();
        let paths = Paths::new(tmp.path().to_path_buf());
        {
            let db = Database::open(paths.clone());
            assert!(db.status().ready);
            db.with(|c| {
                c.execute("INSERT INTO ideas (id, title, created_at, updated_at) VALUES ('1', 'Persistente', 1, 1)", [])?;
                Ok(())
            })
            .unwrap();
        }
        let db = Database::open(paths);
        let title: String =
            db.with(|c| Ok(c.query_row("SELECT title FROM ideas WHERE id = '1'", [], |r| r.get(0))?)).unwrap();
        assert_eq!(title, "Persistente");
    }

    #[test]
    fn damaged_file_starts_in_failed_state_and_recovers_from_backup() {
        let tmp = tempfile::tempdir().unwrap();
        let paths = Paths::new(tmp.path().to_path_buf());
        let backup_path = {
            let db = Database::open(paths.clone());
            db.with(|c| {
                c.execute("INSERT INTO ideas (id, title, created_at, updated_at) VALUES ('1', 'Salva', 1, 1)", [])?;
                Ok(())
            })
            .unwrap();
            db.with(|c| backup::create(c, &paths.backups_dir, backup::BackupKind::Manual)).unwrap().path
        };
        for suffix in ["", "-wal", "-shm"] {
            let _ = fs::remove_file(format!("{}{suffix}", paths.db_path.to_string_lossy()));
        }
        fs::write(&paths.db_path, vec![7u8; 8192]).unwrap();

        let db = Database::open(paths.clone());
        let status = db.status();
        assert!(!status.ready);
        assert!(status.error.is_some());
        assert!(matches!(db.with(|_| Ok(())), Err(AppError::DatabaseUnavailable(_))));

        db.restore(Path::new(&backup_path)).unwrap();
        assert!(db.status().ready);
        let n: i64 = db.with(|c| Ok(c.query_row("SELECT COUNT(*) FROM ideas", [], |r| r.get(0))?)).unwrap();
        assert_eq!(n, 1);
    }

    #[test]
    fn auto_backup_respects_interval() {
        let tmp = tempfile::tempdir().unwrap();
        let db = Database::open(Paths::new(tmp.path().to_path_buf()));
        assert!(db.auto_backup_if_due().unwrap().is_some(), "first run creates one");
        assert!(db.auto_backup_if_due().unwrap().is_none(), "not due again right away");
        db.with(|c| {
            c.execute("INSERT INTO user_settings (key, value, updated_at) VALUES ('backup.autoIntervalHours', '0', 1)", [])?;
            Ok(())
        })
        .unwrap();
        assert!(db.auto_backup_if_due().unwrap().is_none());
    }
}
