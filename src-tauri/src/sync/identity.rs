//! A database copied to another device (a backup restored on the phone, say)
//! carries the first device's id. Two devices writing under one id would
//! overwrite each other's files, so each installation keeps a marker outside
//! the database; when the database's marker is someone else's, this copy gets
//! a new device id and starts its own exchange.

use std::fs;
use std::path::Path;

use rusqlite::Connection;

use super::engine;
use crate::error::AppResult;

const FILE: &str = "sync-installation";

fn random_id() -> String {
    let mut b = [0u8; 16];
    let _ = getrandom::getrandom(&mut b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    let h: String = b.iter().map(|x| format!("{x:02x}")).collect();
    format!("{}-{}-{}-{}-{}", &h[0..8], &h[8..12], &h[12..16], &h[16..20], &h[20..32])
}

/// Returns true when this database came from another installation and was given a new identity.
pub fn reconcile(conn: &Connection, data_dir: &Path) -> AppResult<bool> {
    let path = data_dir.join(FILE);
    let mine = match fs::read_to_string(&path) {
        Ok(s) if !s.trim().is_empty() => s.trim().to_string(),
        _ => {
            let id = random_id();
            fs::create_dir_all(data_dir)?;
            fs::write(&path, &id)?;
            id
        }
    };
    match engine::meta(conn, "sync.installation")? {
        Some(m) if m == mine => Ok(false),
        None => {
            engine::set_meta(conn, "sync.installation", Some(&mine))?;
            Ok(false)
        }
        Some(_) => {
            if engine::device_id(conn)?.is_some() {
                engine::set_meta(conn, "device_id", Some(&random_id()))?;
            }
            conn.execute("UPDATE sync_devices SET is_current = 0", [])?;
            engine::reset_exchange(conn)?;
            engine::set_meta(conn, "sync.installation", Some(&mine))?;
            Ok(true)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_copied_database_gets_its_own_identity() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        let c = engine::tests::db("dev-a");
        assert!(!reconcile(&c, a.path()).unwrap(), "first open just takes the marker");
        assert!(!reconcile(&c, a.path()).unwrap(), "same installation again");
        engine::set_cursor(&c, "x", 3).unwrap();
        // The same database opened by another installation.
        assert!(reconcile(&c, b.path()).unwrap());
        let id = engine::device_id(&c).unwrap().unwrap();
        assert_ne!(id, "dev-a");
        assert_eq!(id.len(), 36);
        assert!(engine::cursors(&c).unwrap().is_empty());
        assert!(!reconcile(&c, b.path()).unwrap());
    }
}
