//! Versioned schema migrations.
//!
//! Migration files live in `src-tauri/migrations/NNNN_name.sql` and are embedded in
//! the binary. The same files are imported by the frontend's browser driver, so
//! both runtimes always share one schema. Rules:
//!   * never edit a migration that has shipped; add a new one;
//!   * every migration runs inside a transaction;
//!   * a database written by a newer app version is refused instead of being
//!     "downgraded" (that could destroy data).

use rusqlite::{params, Connection};
use sha2::{Digest, Sha256};

use crate::error::{AppError, AppResult};

pub struct Migration {
    pub version: i64,
    pub name: &'static str,
    pub sql: &'static str,
}

pub const MIGRATIONS: &[Migration] = &[
    Migration {
        version: 1,
        name: "core",
        sql: include_str!("../../migrations/0001_core.sql"),
    },
    Migration {
        version: 2,
        name: "content_schedule",
        sql: include_str!("../../migrations/0002_content_schedule.sql"),
    },
    Migration {
        version: 3,
        name: "creator_profile",
        sql: include_str!("../../migrations/0003_creator_profile.sql"),
    },
    Migration {
        version: 4,
        name: "productivity",
        sql: include_str!("../../migrations/0004_productivity.sql"),
    },
    Migration {
        version: 5,
        name: "preflight_strategy",
        sql: include_str!("../../migrations/0005_preflight_strategy.sql"),
    },
    Migration {
        version: 6,
        name: "workflow",
        sql: include_str!("../../migrations/0006_workflow.sql"),
    },
    Migration {
        version: 7,
        name: "distribute",
        sql: include_str!("../../migrations/0007_distribute.sql"),
    },
    Migration {
        version: 8,
        name: "sync",
        sql: include_str!("../../migrations/0008_sync.sql"),
    },
    Migration {
        version: 9,
        name: "assistant",
        sql: include_str!("../../migrations/0009_assistant.sql"),
    },
    Migration {
        version: 10,
        name: "creator_identity",
        sql: include_str!("../../migrations/0010_creator_identity.sql"),
    },
    Migration {
        version: 11,
        name: "desflopa",
        sql: include_str!("../../migrations/0011_desflopa.sql"),
    },
    Migration {
        version: 12,
        name: "sync_merge",
        sql: include_str!("../../migrations/0012_sync_merge.sql"),
    },
];

pub fn latest_version() -> i64 {
    MIGRATIONS.last().map(|m| m.version).unwrap_or(0)
}

fn checksum(sql: &str) -> String {
    let digest = Sha256::digest(sql.as_bytes());
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

fn ensure_table(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS app_migrations (
           version    INTEGER PRIMARY KEY,
           name       TEXT NOT NULL,
           checksum   TEXT NOT NULL,
           applied_at INTEGER NOT NULL
         ) STRICT;",
    )?;
    Ok(())
}

/// Highest applied migration, 0 for a fresh database.
pub fn current_version(conn: &Connection) -> AppResult<i64> {
    ensure_table(conn)?;
    let v: Option<i64> = conn.query_row("SELECT MAX(version) FROM app_migrations", [], |r| r.get(0))?;
    Ok(v.unwrap_or(0))
}

/// Migrations that still have to run against `conn`.
pub fn pending(conn: &Connection) -> AppResult<Vec<&'static Migration>> {
    let current = current_version(conn)?;
    if current > latest_version() {
        return Err(AppError::DatabaseUnavailable(format!(
            "o banco de dados foi criado por uma versão mais nova do IMUNIXX (esquema {current}, \
             esta versão conhece até {}). Atualize o aplicativo para abrir seus dados.",
            latest_version()
        )));
    }
    Ok(MIGRATIONS.iter().filter(|m| m.version > current).collect())
}

/// Applies every pending migration, each one atomically. Returns how many ran.
pub fn apply_pending(conn: &mut Connection) -> AppResult<usize> {
    let todo = pending(conn)?;
    for m in &todo {
        let tx = conn.transaction()?;
        tx.execute_batch(m.sql).map_err(|e| {
            AppError::Other(format!("falha ao aplicar a migração {} ({}): {e}", m.version, m.name))
        })?;
        tx.execute(
            "INSERT INTO app_migrations (version, name, checksum, applied_at) VALUES (?1, ?2, ?3, ?4)",
            params![m.version, m.name, checksum(m.sql), chrono::Utc::now().timestamp_millis()],
        )?;
        tx.commit()?;
        log::info!("migration {} ({}) applied", m.version, m.name);
    }
    verify_checksums(conn)?;
    Ok(todo.len())
}

/// Warns (does not fail) when a shipped migration file was edited afterwards.
fn verify_checksums(conn: &Connection) -> AppResult<()> {
    let mut stmt = conn.prepare("SELECT version, checksum FROM app_migrations")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?;
    for row in rows {
        let (version, stored) = row?;
        if let Some(m) = MIGRATIONS.iter().find(|m| m.version == version) {
            if checksum(m.sql) != stored {
                log::warn!("migration {version} differs from the one applied to this database");
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mem() -> Connection {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        c
    }

    #[test]
    fn upgrades_a_v1_database_keeping_its_rows() {
        let mut c = mem();
        ensure_table(&c).unwrap();
        let v1 = &MIGRATIONS[0];
        c.execute_batch(v1.sql).unwrap();
        c.execute(
            "INSERT INTO app_migrations (version, name, checksum, applied_at) VALUES (1, 'core', ?1, 0)",
            [checksum(v1.sql)],
        )
        .unwrap();
        c.execute(
            "INSERT INTO content_items (id, title, created_at, updated_at) VALUES ('c1', 'Antigo', 1, 1)",
            [],
        )
        .unwrap();
        assert_eq!(apply_pending(&mut c).unwrap(), MIGRATIONS.len() - 1);
        let (title, all_day): (String, i64) = c
            .query_row("SELECT title, scheduled_all_day FROM content_items WHERE id = 'c1'", [], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .unwrap();
        assert_eq!((title.as_str(), all_day), ("Antigo", 0));
    }

    #[test]
    fn creator_profile_is_a_single_row() {
        let mut c = mem();
        apply_pending(&mut c).unwrap();
        c.execute(
            "INSERT INTO creator_profiles (id, created_at, updated_at) VALUES ('creator-profile', 1, 1)",
            [],
        )
        .unwrap();
        let second = c.execute(
            "INSERT INTO creator_profiles (id, created_at, updated_at) VALUES ('another', 1, 1)",
            [],
        );
        assert!(second.is_err(), "only the fixed profile id is accepted");
        let changes: i64 = c
            .query_row("SELECT COUNT(*) FROM sync_changes WHERE entity = 'creator_profiles'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(changes, 1);
    }

    #[test]
    fn productivity_rebuild_keeps_goals_and_their_change_log() {
        let mut c = mem();
        ensure_table(&c).unwrap();
        for m in MIGRATIONS.iter().filter(|m| m.version < 4) {
            c.execute_batch(m.sql).unwrap();
            c.execute(
                "INSERT INTO app_migrations (version, name, checksum, applied_at) VALUES (?1, ?2, ?3, 0)",
                params![m.version, m.name, checksum(m.sql)],
            )
            .unwrap();
        }
        c.execute(
            "INSERT INTO goals (id, period, metric, target, created_at, updated_at) VALUES ('g1', 'week', 'content_published', 3, 1, 1)",
            [],
        )
        .unwrap();
        assert_eq!(apply_pending(&mut c).unwrap(), MIGRATIONS.len() - 3);
        let (target, platform): (i64, Option<String>) = c
            .query_row("SELECT target, platform FROM goals WHERE id = 'g1'", [], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap();
        assert_eq!((target, platform), (3, None));
        // New metrics and the platform column are accepted, and writes still reach the change log.
        c.execute(
            "INSERT INTO goals (id, period, metric, target, platform, created_at, updated_at) VALUES ('g2', 'month', 'content_published', 8, 'tiktok', 2, 2)",
            [],
        )
        .unwrap();
        c.execute("UPDATE goals SET target = 4, updated_at = 3 WHERE id = 'g1'", []).unwrap();
        let logged: i64 = c
            .query_row("SELECT COUNT(*) FROM sync_changes WHERE entity = 'goals'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(logged, 3, "insert before the rebuild, insert and update after it");
        assert!(c
            .execute("INSERT INTO goals (id, period, metric, target, platform, created_at, updated_at) VALUES ('g3', 'week', 'ideas_created', 1, 'myspace', 1, 1)", [])
            .is_err());
        assert!(c
            .execute("INSERT INTO work_sessions (id, kind, started_at, local_date, minutes, created_at, updated_at) VALUES ('w1', 'editing', 1, '2026-12-17', 0, 1, 1)", [])
            .is_err(), "a session needs at least one minute");
    }

    #[test]
    fn preflight_update_keeps_content_and_series() {
        let mut c = mem();
        ensure_table(&c).unwrap();
        for m in MIGRATIONS.iter().filter(|m| m.version < 5) {
            c.execute_batch(m.sql).unwrap();
            c.execute(
                "INSERT INTO app_migrations (version, name, checksum, applied_at) VALUES (?1, ?2, ?3, 0)",
                params![m.version, m.name, checksum(m.sql)],
            )
            .unwrap();
        }
        c.execute("INSERT INTO series (id, name, created_at, updated_at) VALUES ('s1', 'Receitas', 1, 1)", [])
            .unwrap();
        c.execute(
            "INSERT INTO content_items (id, title, series_id, created_at, updated_at) VALUES ('c1', 'Pão', 's1', 1, 1)",
            [],
        )
        .unwrap();
        assert_eq!(apply_pending(&mut c).unwrap() as i64, latest_version() - 4);
        let (script, series, status): (String, String, String) = c
            .query_row(
                "SELECT c.script, c.series_id, s.status FROM content_items c JOIN series s ON s.id = c.series_id",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .unwrap();
        assert_eq!((script.as_str(), series.as_str(), status.as_str()), ("", "s1", "active"));
        c.execute(
            "INSERT INTO preflight_reviews (id, subject_type, subject_id, platform, created_at, updated_at) VALUES ('r1', 'content', 'c1', 'youtube', 2, 2)",
            [],
        )
        .unwrap();
        let bad = c.execute(
            "INSERT INTO preflight_reviews (id, subject_type, subject_id, platform, created_at, updated_at) VALUES ('r2', 'content', 'c1', 'facebook', 2, 2)",
            [],
        );
        assert!(bad.is_err(), "Facebook stays out of scope");
        let logged: i64 = c
            .query_row("SELECT COUNT(*) FROM sync_changes WHERE entity = 'preflight_reviews'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(logged, 1);
    }

    #[test]
    fn applies_all_migrations_on_fresh_db() {
        let mut c = mem();
        assert_eq!(apply_pending(&mut c).unwrap(), MIGRATIONS.len());
        assert_eq!(current_version(&c).unwrap(), latest_version());
        // Idempotent.
        assert_eq!(apply_pending(&mut c).unwrap(), 0);
    }

    #[test]
    fn refuses_database_from_newer_version() {
        let mut c = mem();
        apply_pending(&mut c).unwrap();
        c.execute(
            "INSERT INTO app_migrations (version, name, checksum, applied_at) VALUES (9999, 'future', '', 0)",
            [],
        )
        .unwrap();
        assert!(matches!(pending(&c), Err(AppError::DatabaseUnavailable(_))));
    }

    #[test]
    fn change_log_triggers_record_writes_and_respect_remote_flag() {
        let mut c = mem();
        apply_pending(&mut c).unwrap();
        c.execute(
            "INSERT INTO ideas (id, title, created_at, updated_at, device_id) VALUES ('a', 'Ideia', 1, 1, 'dev')",
            [],
        )
        .unwrap();
        c.execute("UPDATE ideas SET title = 'Nova', version = 2, updated_at = 2 WHERE id = 'a'", []).unwrap();
        let n: i64 = c.query_row("SELECT COUNT(*) FROM sync_changes WHERE entity_id = 'a'", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 2);

        c.execute("INSERT INTO sync_metadata (key, value) VALUES ('applying_remote', '1')", []).unwrap();
        c.execute("UPDATE ideas SET title = 'Remota', version = 3, updated_at = 3 WHERE id = 'a'", []).unwrap();
        let n: i64 = c.query_row("SELECT COUNT(*) FROM sync_changes WHERE entity_id = 'a'", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 2, "remote changes must not be re-logged");
    }

    #[test]
    fn constraints_reject_invalid_rows() {
        let mut c = mem();
        apply_pending(&mut c).unwrap();
        let bad_status = c.execute(
            "INSERT INTO ideas (id, title, status, created_at, updated_at) VALUES ('x', 'T', 'nope', 1, 1)",
            [],
        );
        assert!(bad_status.is_err());
        let empty_title =
            c.execute("INSERT INTO ideas (id, title, created_at, updated_at) VALUES ('y', '   ', 1, 1)", []);
        assert!(empty_title.is_err());
    }

    #[test]
    fn workflow_update_adds_assets_and_templates_without_touching_content() {
        let mut c = mem();
        ensure_table(&c).unwrap();
        for m in MIGRATIONS.iter().filter(|m| m.version < 6) {
            c.execute_batch(m.sql).unwrap();
            c.execute(
                "INSERT INTO app_migrations (version, name, checksum, applied_at) VALUES (?1, ?2, ?3, 0)",
                params![m.version, m.name, checksum(m.sql)],
            )
            .unwrap();
        }
        c.execute("INSERT INTO content_items (id, title, created_at, updated_at) VALUES ('c1', 'Pão', 1, 1)", [])
            .unwrap();
        assert_eq!(apply_pending(&mut c).unwrap(), MIGRATIONS.iter().filter(|m| m.version >= 6).count());
        let title: String = c.query_row("SELECT title FROM content_items WHERE id = 'c1'", [], |r| r.get(0)).unwrap();
        assert_eq!(title, "Pão");
        c.execute(
            "INSERT INTO assets (id, name, path, created_at, updated_at) VALUES ('a1', 'v.mp4', 'C:\\V\\v.mp4', 1, 1)",
            [],
        )
        .unwrap();
        let dup = c.execute(
            "INSERT INTO assets (id, name, path, created_at, updated_at) VALUES ('a2', 'v.mp4', 'c:\\v\\V.MP4', 1, 1)",
            [],
        );
        assert!(dup.is_err(), "the same file is listed once, whatever the case");
        c.execute("INSERT INTO content_assets (id, content_item_id, asset_id, created_at, updated_at) VALUES ('l1', 'c1', 'a1', 1, 1)", [])
            .unwrap();
        c.execute("INSERT INTO content_templates (id, name, created_at, updated_at) VALUES ('t1', 'Receita curta', 1, 1)", [])
            .unwrap();
        let logged: i64 = c
            .query_row("SELECT COUNT(*) FROM sync_changes WHERE entity IN ('assets', 'content_assets', 'content_templates')", [], |r| r.get(0))
            .unwrap();
        assert_eq!(logged, 3);
    }

    #[test]
    fn distribute_update_adds_carousels_publisher_and_analytics_without_touching_content() {
        let mut c = mem();
        ensure_table(&c).unwrap();
        for m in MIGRATIONS.iter().filter(|m| m.version < 7) {
            c.execute_batch(m.sql).unwrap();
            c.execute(
                "INSERT INTO app_migrations (version, name, checksum, applied_at) VALUES (?1, ?2, ?3, 0)",
                params![m.version, m.name, checksum(m.sql)],
            )
            .unwrap();
        }
        c.execute("INSERT INTO content_items (id, title, created_at, updated_at) VALUES ('c1', 'Pão', 1, 1)", [])
            .unwrap();
        assert_eq!(apply_pending(&mut c).unwrap(), MIGRATIONS.iter().filter(|m| m.version >= 7).count());
        let title: String = c.query_row("SELECT title FROM content_items WHERE id = 'c1'", [], |r| r.get(0)).unwrap();
        assert_eq!(title, "Pão");
        c.execute("INSERT INTO carousels (id, title, content_item_id, created_at, updated_at) VALUES ('k1', 'Dicas', 'c1', 1, 1)", [])
            .unwrap();
        c.execute("INSERT INTO carousel_slides (id, carousel_id, position, created_at, updated_at) VALUES ('s1', 'k1', 1, 1, 1)", [])
            .unwrap();
        c.execute("INSERT INTO publications (id, title, carousel_id, created_at, updated_at) VALUES ('p1', 'Dicas', 'k1', 1, 1)", [])
            .unwrap();
        c.execute("INSERT INTO publication_targets (id, publication_id, platform, created_at, updated_at) VALUES ('t1', 'p1', 'instagram', 1, 1)", [])
            .unwrap();
        let dup = c.execute("INSERT INTO publication_targets (id, publication_id, platform, created_at, updated_at) VALUES ('t2', 'p1', 'instagram', 1, 1)", []);
        assert!(dup.is_err(), "one destination per platform");
        let bad = c.execute("INSERT INTO publication_targets (id, publication_id, platform, status, created_at, updated_at) VALUES ('t3', 'p1', 'tiktok', 'sent', 1, 1)", []);
        assert!(bad.is_err(), "no status that would claim an automatic send");
        c.execute("INSERT INTO analytics_imports (id, platform, created_at, updated_at) VALUES ('i1', 'youtube', 1, 1)", [])
            .unwrap();
        c.execute("INSERT INTO analytics_rows (id, import_id, platform, views, created_at, updated_at) VALUES ('r1', 'i1', 'youtube', 120, 1, 1)", [])
            .unwrap();
        let logged: i64 = c
            .query_row("SELECT COUNT(DISTINCT entity) FROM sync_changes WHERE entity IN ('carousels', 'carousel_slides', 'publications', 'publication_targets', 'analytics_imports', 'analytics_rows')", [], |r| r.get(0))
            .unwrap();
        assert_eq!(logged, 6);
    }
}
