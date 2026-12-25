//! One round of sync: receive what the other devices wrote, then send what
//! changed here. The database lock is only held for the local steps, never
//! while waiting on the network.

use std::collections::{BTreeMap, BTreeSet};

use super::engine::{self, Applied, Schema};
use super::files::{self, Batch, DeviceInfo, Item, Kind, Name};
use super::remote::{Remote, RemoteFile, SyncError};
use crate::database::{migrations, Database};

/// Rows per file sent (keeps each upload small).
pub const ROWS_PER_FILE: usize = 2000;
/// A device writes a snapshot of everything after this many batches.
pub const SNAPSHOT_EVERY: u64 = 50;
/// More files than this behind, and a snapshot is read instead.
const SNAPSHOT_SHORTCUT: usize = 10;

pub struct Context {
    pub device_name: String,
    pub platform: String,
    pub app_version: String,
    pub now: i64,
}

#[derive(Debug, Default, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub applied: Applied,
    pub sent: usize,
    /// Another device runs a newer IMUNIXX: nothing was received until this one is updated.
    pub newer_elsewhere: bool,
}

#[derive(Default)]
struct Index {
    changes: BTreeMap<String, Vec<(u64, String)>>,
    snapshots: BTreeMap<String, Vec<(u64, String)>>,
    devices: BTreeMap<String, RemoteFile>,
}

fn index(files: &[RemoteFile]) -> Index {
    let mut ix = Index::default();
    for f in files {
        match files::parse(&f.name) {
            Some(Name::Batch { kind: Kind::Changes, device, n }) => ix.changes.entry(device).or_default().push((n, f.id.clone())),
            Some(Name::Batch { kind: Kind::Snapshot, device, n }) => ix.snapshots.entry(device).or_default().push((n, f.id.clone())),
            Some(Name::Device { device }) => {
                ix.devices.insert(device, f.clone());
            }
            None => {}
        }
    }
    for v in ix.changes.values_mut().chain(ix.snapshots.values_mut()) {
        v.sort();
    }
    ix
}

async fn fetch<R: Remote>(remote: &R, id: &str) -> Result<Batch, SyncError> {
    let bytes = remote.download(id).await?;
    files::unpack(&bytes).map_err(SyncError::Other)
}

pub async fn run_once<R: Remote>(db: &Database, remote: &R, ctx: &Context) -> Result<Report, SyncError> {
    let (me, schema_version, cursors) = db.with(|c| {
        Ok((engine::device_id(c)?, migrations::current_version(c)?, engine::cursors(c)?))
    })?;
    let me = me.ok_or_else(|| SyncError::Other("o app ainda está abrindo; tente de novo em instantes".into()))?;
    let ix = index(&remote.list().await?);
    let mut report = Report::default();

    // ── Receive ──────────────────────────────────────────────────────────────
    let mut effective = cursors.clone();
    let mut batches: Vec<Batch> = Vec::new();
    let devices: BTreeSet<&String> = ix.changes.keys().chain(ix.snapshots.keys()).collect();
    for d in &devices {
        let cur = *cursors.get(*d).unwrap_or(&0);
        let pending: Vec<&(u64, String)> = ix.changes.get(*d).map(|v| v.iter().filter(|(n, _)| *n > cur).collect()).unwrap_or_default();
        let gap = pending.first().is_some_and(|(n, _)| *n > cur + 1);
        if let Some((sn, sid)) = ix.snapshots.get(*d).and_then(|v| v.last()) {
            let behind = pending.iter().filter(|(n, _)| n <= sn).count();
            if *sn > cur && (gap || behind > SNAPSHOT_SHORTCUT) {
                let b = fetch(remote, sid).await?;
                for (dev, n) in &b.covers {
                    let e = effective.entry(dev.clone()).or_insert(0);
                    *e = (*e).max(*n);
                }
                batches.push(b);
            }
        }
    }
    let mut advanced: BTreeMap<String, u64> = BTreeMap::new();
    for (d, list) in &ix.changes {
        let cur = *effective.get(d).unwrap_or(&0);
        for (n, id) in list.iter().filter(|(n, _)| *n > cur) {
            batches.push(fetch(remote, id).await?);
            advanced.insert(d.clone(), *n);
        }
    }
    report.newer_elsewhere = batches.iter().any(|b| b.schema > schema_version);
    if !report.newer_elsewhere && !batches.is_empty() {
        let rows: Vec<(String, engine::Row)> = batches.into_iter().flat_map(|b| b.rows.into_iter().map(|i| (i.t, i.r))).collect();
        report.applied = db.with(|c| {
            let schema = Schema::load(c)?;
            let applied = engine::apply(c, &schema, &me, rows, ctx.now)?;
            for (d, n) in effective.iter().chain(advanced.iter()) {
                if cursors.get(d).map_or(true, |c0| n > c0) {
                    engine::set_cursor(c, d, *n)?;
                }
            }
            Ok(applied)
        })?;
    }

    // ── Send ─────────────────────────────────────────────────────────────────
    let own_max = ix
        .changes
        .get(&me)
        .and_then(|v| v.last())
        .map(|(n, _)| *n)
        .max(ix.snapshots.get(&me).and_then(|v| v.last()).map(|(n, _)| *n))
        .unwrap_or(0);
    let mut last = db.with(|c| Ok(engine::meta(c, "sync.last_batch")?.and_then(|v| v.parse::<u64>().ok()).unwrap_or(0)))?.max(own_max);
    loop {
        let out = db.with(|c| {
            let schema = Schema::load(c)?;
            engine::outgoing(c, &schema, ROWS_PER_FILE)
        })?;
        if out.marks.is_empty() && out.rows.is_empty() {
            break;
        }
        let n = last + 1;
        let batch = Batch {
            format: files::FORMAT,
            schema: schema_version,
            device: me.clone(),
            n,
            created_at: ctx.now,
            covers: BTreeMap::new(),
            rows: out.rows.into_iter().map(|(t, r)| Item { t, r }).collect(),
        };
        let count = batch.rows.len();
        remote.create(&files::batch_name(Kind::Changes, &me, n), files::pack(&batch).map_err(SyncError::Other)?).await?;
        db.with(|c| {
            engine::mark_sent(c, &out.marks, ctx.now)?;
            engine::mark_settings_sent(c, out.settings_upto)?;
            engine::set_meta(c, "sync.last_batch", Some(&n.to_string()))?;
            engine::set_cursor(c, &me, n)
        })?;
        report.sent += count;
        last = n;
    }

    // ── Snapshot and clean-up of this device's old files ────────────────────
    let last_snapshot = ix.snapshots.get(&me).and_then(|v| v.last()).map(|(n, _)| *n).unwrap_or(0);
    if last >= last_snapshot + SNAPSHOT_EVERY && !report.newer_elsewhere {
        let (rows, covers) = db.with(|c| {
            let schema = Schema::load(c)?;
            Ok((engine::all_rows(c, &schema)?, engine::cursors(c)?))
        })?;
        let mut covers = covers;
        covers.insert(me.clone(), last);
        let snap = Batch {
            format: files::FORMAT,
            schema: schema_version,
            device: me.clone(),
            n: last,
            created_at: ctx.now,
            covers,
            rows: rows.into_iter().map(|(t, r)| Item { t, r }).collect(),
        };
        remote.create(&files::batch_name(Kind::Snapshot, &me, last), files::pack(&snap).map_err(SyncError::Other)?).await?;
        db.with(|c| engine::set_meta(c, "sync.last_snapshot", Some(&last.to_string())))?;
        // Keep this snapshot and the one before; older files of this device go.
        if let Some((prev, _)) = ix.snapshots.get(&me).and_then(|v| v.last()) {
            for (n, id) in ix.changes.get(&me).into_iter().flatten() {
                if n <= prev {
                    remote.delete(id).await?;
                }
            }
            for (n, id) in ix.snapshots.get(&me).into_iter().flatten() {
                if n < prev {
                    remote.delete(id).await?;
                }
            }
        }
    }

    // ── This device's card, and the other devices' ──────────────────────────
    let info = DeviceInfo {
        name: ctx.device_name.clone(),
        platform: ctx.platform.clone(),
        app_version: ctx.app_version.clone(),
        last_sync_at: ctx.now,
    };
    let bytes = serde_json::to_vec(&info).map_err(|e| SyncError::Other(e.to_string()))?;
    match ix.devices.get(&me) {
        Some(f) => remote.replace(&f.id, bytes).await?,
        None => {
            remote.create(&files::device_name(&me), bytes).await?;
        }
    }
    let known: BTreeMap<String, i64> = db.with(|c| {
        let mut stmt = c.prepare("SELECT id, last_seen_at FROM sync_devices")?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<_, _>>()?;
        Ok(rows)
    })?;
    for (d, f) in &ix.devices {
        if d == &me || known.get(d).is_some_and(|seen| *seen >= f.modified) {
            continue;
        }
        let Ok(info) = serde_json::from_slice::<DeviceInfo>(&remote.download(&f.id).await?) else { continue };
        db.with(|c| {
            c.execute(
                "INSERT INTO sync_devices (id, name, platform, is_current, created_at, last_seen_at) VALUES (?1, ?2, ?3, 0, ?4, ?5)
                 ON CONFLICT(id) DO UPDATE SET name = excluded.name, platform = excluded.platform, last_seen_at = excluded.last_seen_at",
                rusqlite::params![d, info.name, info.platform, f.modified.max(info.last_sync_at), f.modified],
            )?;
            Ok(())
        })?;
    }
    db.with(|c| engine::set_meta(c, "sync.last_ok", Some(&ctx.now.to_string())))?;
    Ok(report)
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

    fn ctx(now: i64) -> Context {
        Context { device_name: "Teste".into(), platform: "test".into(), app_version: "0.0.0".into(), now }
    }

    fn add_idea(db: &Database, id: &str, title: &str, at: i64, me: &str) {
        db.with(|c| {
            c.execute(
                "INSERT INTO ideas (id, title, created_at, updated_at, device_id) VALUES (?1, ?2, ?3, ?3, ?4)",
                rusqlite::params![id, title, at, me],
            )?;
            Ok(())
        })
        .unwrap();
    }

    fn titles(db: &Database) -> Vec<String> {
        db.with(|c| {
            let mut s = c.prepare("SELECT title FROM ideas WHERE deleted_at IS NULL ORDER BY id")?;
            let v = s.query_map([], |r| r.get(0))?.collect::<Result<_, _>>()?;
            Ok(v)
        })
        .unwrap()
    }

    fn block<F: std::future::Future>(f: F) -> F::Output {
        tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(f)
    }

    #[test]
    fn phone_and_computer_see_each_others_changes() {
        let dir = tempfile::tempdir().unwrap();
        let remote = MemoryRemote::default();
        let pc = device(&dir, "pc");
        let phone = device(&dir, "phone");
        add_idea(&pc, "01", "Feita no computador", 100, "pc");
        let r = block(run_once(&pc, &remote, &ctx(1000))).unwrap();
        assert_eq!(r.sent, 1);
        add_idea(&phone, "02", "Feita no celular", 200, "phone");
        let r = block(run_once(&phone, &remote, &ctx(2000))).unwrap();
        assert_eq!(r.applied.rows, 1);
        assert_eq!(r.sent, 1);
        let r = block(run_once(&pc, &remote, &ctx(3000))).unwrap();
        assert_eq!(r.applied.rows, 1);
        assert_eq!(r.sent, 0);
        assert_eq!(titles(&pc), titles(&phone));
        assert_eq!(titles(&pc).len(), 2);
        // Nothing new: nothing moves.
        let r = block(run_once(&phone, &remote, &ctx(4000))).unwrap();
        assert_eq!((r.applied.rows, r.sent), (0, 0));
        // Each knows the other's name.
        let n: i64 = pc.with(|c| Ok(c.query_row("SELECT COUNT(*) FROM sync_devices WHERE id = 'phone'", [], |r| r.get(0))?)).unwrap();
        assert_eq!(n, 1);
    }

    #[test]
    fn ready_content_on_each_device_survives_the_first_sync() {
        let dir = tempfile::tempdir().unwrap();
        let remote = MemoryRemote::default();
        let pc = device(&dir, "pc");
        let phone = device(&dir, "phone");
        let add = |db: &Database, id: &str, title: &str, me: &str, at: i64| {
            db.with(|c| {
                c.execute(
                    "INSERT INTO content_items (id, title, description, stage, status, created_at, updated_at, device_id)
                     VALUES (?1, ?2, 'Descrição pronta', 'ready', 'in_review', ?3, ?3, ?4)",
                    rusqlite::params![id, title, at, me],
                )?;
                c.execute(
                    "INSERT INTO content_platforms (id, content_item_id, platform, format, created_at, updated_at, device_id)
                     VALUES (?1 || 'p', ?1, 'youtube', 'short', ?2, ?2, ?3)",
                    rusqlite::params![id, at, me],
                )?;
                Ok(())
            })
            .unwrap();
        };
        add(&pc, "0a", "Pronto no computador", "pc", 100);
        add(&phone, "0b", "Pronto no celular", "phone", 150);
        block(run_once(&pc, &remote, &ctx(1000))).unwrap();
        block(run_once(&phone, &remote, &ctx(2000))).unwrap();
        block(run_once(&pc, &remote, &ctx(3000))).unwrap();
        for db in [&pc, &phone] {
            let rows: Vec<(String, String, String, i64)> = db
                .with(|c| {
                    let mut s = c.prepare(
                        "SELECT c.title, c.description, c.stage, COUNT(p.id) FROM content_items c
                         LEFT JOIN content_platforms p ON p.content_item_id = c.id AND p.deleted_at IS NULL
                         WHERE c.deleted_at IS NULL GROUP BY c.id ORDER BY c.id",
                    )?;
                    let v = s.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?.collect::<Result<_, _>>()?;
                    Ok(v)
                })
                .unwrap();
            assert_eq!(
                rows,
                vec![
                    ("Pronto no computador".into(), "Descrição pronta".into(), "ready".into(), 1),
                    ("Pronto no celular".into(), "Descrição pronta".into(), "ready".into(), 1),
                ]
            );
        }
    }

    #[test]
    fn a_failed_upload_keeps_the_changes_for_next_time() {
        let dir = tempfile::tempdir().unwrap();
        let remote = MemoryRemote::default();
        let pc = device(&dir, "pc");
        add_idea(&pc, "01", "x", 100, "pc");
        *remote.fail.lock().unwrap() = Some(SyncError::Offline("sem internet".into()));
        assert!(block(run_once(&pc, &remote, &ctx(1000))).is_err());
        assert_eq!(pc.with(|c| engine::pending_count(c)).unwrap(), 1);
        *remote.fail.lock().unwrap() = None;
        assert_eq!(block(run_once(&pc, &remote, &ctx(2000))).unwrap().sent, 1);
        assert_eq!(pc.with(|c| engine::pending_count(c)).unwrap(), 0);
    }

    #[test]
    fn a_new_device_starts_from_a_snapshot_after_clean_up() {
        let dir = tempfile::tempdir().unwrap();
        let remote = MemoryRemote::default();
        let pc = device(&dir, "pc");
        // Enough rounds for two snapshots, so old files are cleaned up.
        for i in 0..(SNAPSHOT_EVERY * 2 + 3) {
            add_idea(&pc, &format!("{i:04}"), &format!("ideia {i}"), 100 + i as i64, "pc");
            block(run_once(&pc, &remote, &ctx(1000 + i as i64))).unwrap();
        }
        let names = remote.names();
        assert!(names.iter().filter(|n| n.starts_with("imx1-s-pc-")).count() == 2, "{names:?}");
        assert!(!names.iter().any(|n| n == &files::batch_name(Kind::Changes, "pc", 1)), "first batch was cleaned up");
        let phone = device(&dir, "phone");
        block(run_once(&phone, &remote, &ctx(9000))).unwrap();
        assert_eq!(titles(&phone).len() as u64, SNAPSHOT_EVERY * 2 + 3);
        assert_eq!(titles(&phone), titles(&pc));
    }

    #[test]
    fn a_device_on_an_older_version_waits_instead_of_half_applying() {
        let dir = tempfile::tempdir().unwrap();
        let remote = MemoryRemote::default();
        let pc = device(&dir, "pc");
        let batch = Batch {
            format: files::FORMAT,
            schema: 999,
            device: "future".into(),
            n: 1,
            created_at: 1,
            covers: BTreeMap::new(),
            rows: vec![],
        };
        block(remote.create(&files::batch_name(Kind::Changes, "future", 1), files::pack(&batch).unwrap())).unwrap();
        add_idea(&pc, "01", "x", 100, "pc");
        let r = block(run_once(&pc, &remote, &ctx(1000))).unwrap();
        assert!(r.newer_elsewhere);
        assert_eq!(r.sent, 1, "this device still sends its own changes");
        assert!(pc.with(|c| engine::cursors(c)).unwrap().get("future").is_none());
    }

    #[test]
    fn many_changes_are_split_in_files() {
        let dir = tempfile::tempdir().unwrap();
        let remote = MemoryRemote::default();
        let pc = device(&dir, "pc");
        pc.with(|c| {
            let tx = c.transaction()?;
            for i in 0..(ROWS_PER_FILE + 5) {
                tx.execute(
                    "INSERT INTO ideas (id, title, created_at, updated_at, device_id) VALUES (?1, 't', 1, 1, 'pc')",
                    [format!("{i:06}")],
                )?;
            }
            tx.commit()?;
            Ok(())
        })
        .unwrap();
        let r = block(run_once(&pc, &remote, &ctx(1000))).unwrap();
        assert_eq!(r.sent, ROWS_PER_FILE + 5);
        assert_eq!(remote.names().iter().filter(|n| n.starts_with("imx1-c-pc-")).count(), 2);
    }
}
