//! Data from before the app was renamed from CreatorDoc to IMUNIXX (ADR 0008).
//!
//! The app identifier changed with the name, so the data folder did too:
//! `%APPDATA%\app.creatordoc.desktop` → `%APPDATA%\app.imunixx.desktop`. On the
//! first start under the new name, the database and its backups are copied
//! over. The old folder is never changed or deleted.

use std::fs;
use std::path::Path;

use rusqlite::{Connection, OpenFlags};

use crate::database::DB_FILE;
use crate::error::AppResult;

pub const LEGACY_IDENTIFIER: &str = "app.creatordoc.desktop";

/// Whether this run brought the old data over (the UI says so once).
pub struct Imported(pub bool);

/// Copies the old installation's data into `data_dir`, only when `data_dir`
/// has no database yet. Returns whether anything was imported.
pub fn import(data_dir: &Path, legacy_dir: &Path) -> AppResult<bool> {
    let new_db = data_dir.join(DB_FILE);
    let old_db = legacy_dir.join(DB_FILE);
    if new_db.exists() || !old_db.is_file() {
        return Ok(false);
    }
    fs::create_dir_all(data_dir)?;

    // A consistent single-file copy that includes what is still in the WAL.
    // If the old file cannot be read as a database, its files are copied as
    // they are, so the normal recovery screen deals with it.
    let staging = data_dir.join(format!("{DB_FILE}.importing"));
    if staging.exists() {
        fs::remove_file(&staging)?; // our own leftover from an interrupted import
    }
    let vacuumed = Connection::open_with_flags(&old_db, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .and_then(|c| c.execute("VACUUM INTO ?1", [staging.to_string_lossy().as_ref()]).map(|_| ()));
    match vacuumed {
        Ok(()) => fs::rename(&staging, &new_db)?,
        Err(e) => {
            log::warn!("old database could not be read ({e}); copying its files as they are");
            for suffix in ["", "-wal", "-shm"] {
                let from = legacy_dir.join(format!("{DB_FILE}{suffix}"));
                if from.is_file() {
                    fs::copy(&from, data_dir.join(format!("{DB_FILE}{suffix}")))?;
                }
            }
        }
    }

    let old_backups = legacy_dir.join("backups");
    if old_backups.is_dir() {
        let new_backups = data_dir.join("backups");
        fs::create_dir_all(&new_backups)?;
        for entry in fs::read_dir(&old_backups)? {
            let entry = entry?;
            let dest = new_backups.join(entry.file_name());
            if entry.path().is_file() && !dest.exists() {
                fs::copy(entry.path(), dest)?;
            }
        }
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn old_install(dir: &Path) {
        fs::create_dir_all(dir.join("backups")).unwrap();
        let c = Connection::open(dir.join(DB_FILE)).unwrap();
        c.execute_batch(
            "PRAGMA journal_mode = WAL;
             CREATE TABLE ideas (title TEXT);
             INSERT INTO ideas VALUES ('Bolo de cenoura');",
        )
        .unwrap();
        // Left open on purpose: the row may still be only in the WAL.
        std::mem::forget(c);
        fs::write(dir.join("backups").join("creatordoc_2026-12-17_10-00-00_auto.sqlite3"), b"backup").unwrap();
    }

    #[test]
    fn copies_database_and_backups_and_keeps_the_old_folder() {
        let tmp = tempfile::tempdir().unwrap();
        let (old, new) = (tmp.path().join("old"), tmp.path().join("new"));
        old_install(&old);

        assert!(import(&new, &old).unwrap());

        let c = Connection::open(new.join(DB_FILE)).unwrap();
        let title: String = c.query_row("SELECT title FROM ideas", [], |r| r.get(0)).unwrap();
        assert_eq!(title, "Bolo de cenoura");
        assert!(new.join("backups").join("creatordoc_2026-12-17_10-00-00_auto.sqlite3").is_file());
        assert!(old.join(DB_FILE).is_file(), "the old database stays where it was");
        assert!(!new.join(format!("{DB_FILE}.importing")).exists());
    }

    #[test]
    fn never_touches_an_existing_database() {
        let tmp = tempfile::tempdir().unwrap();
        let (old, new) = (tmp.path().join("old"), tmp.path().join("new"));
        old_install(&old);
        fs::create_dir_all(&new).unwrap();
        fs::write(new.join(DB_FILE), b"current").unwrap();

        assert!(!import(&new, &old).unwrap());
        assert_eq!(fs::read(new.join(DB_FILE)).unwrap(), b"current");
    }

    #[test]
    fn nothing_to_import_on_a_fresh_install() {
        let tmp = tempfile::tempdir().unwrap();
        assert!(!import(&tmp.path().join("new"), &tmp.path().join("old")).unwrap());
    }

    #[test]
    fn a_damaged_old_file_is_copied_as_is() {
        let tmp = tempfile::tempdir().unwrap();
        let (old, new) = (tmp.path().join("old"), tmp.path().join("new"));
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join(DB_FILE), vec![7u8; 4096]).unwrap();

        assert!(import(&new, &old).unwrap());
        assert_eq!(fs::read(new.join(DB_FILE)).unwrap(), vec![7u8; 4096]);
    }
}
