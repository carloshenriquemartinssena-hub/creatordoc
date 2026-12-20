//! The database side of sync: what to send, and how rows from other devices
//! are applied. No network here, so all of it runs in tests against real
//! SQLite files.
//!
//! Rules (docs/adr/0016-sincronizacao.md):
//!   * a row is sent whole, as it is now, once the change log says it changed;
//!   * the newer row wins: updated_at, then version, then device_id;
//!   * rows are upserted (never INSERT OR REPLACE, which would delete and
//!     cascade), with the change-log triggers off so they are not sent back;
//!   * two live rows that collide on a unique rule keep the lower id on every
//!     device; the other is soft-deleted and remembered in `sync_merges`.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use rusqlite::types::Value as SqlValue;
use rusqlite::{params, params_from_iter, Connection, OptionalExtension};
use serde_json::Value;

use crate::error::{AppError, AppResult};

pub type Row = BTreeMap<String, Value>;

#[derive(Debug, Clone)]
struct Unique {
    /// Column and its collation (NOCASE etc.), when the index names one.
    cols: Vec<(String, Option<String>)>,
    /// The index only covers live rows (`WHERE deleted_at IS NULL`).
    live_only: bool,
}

#[derive(Debug, Clone)]
pub struct Table {
    pub name: String,
    columns: Vec<String>,
    /// (column, parent table) for references to other synced tables.
    refs: Vec<(String, String)>,
    uniques: Vec<Unique>,
}

/// The synced tables of this database, parents before children.
#[derive(Debug, Clone)]
pub struct Schema {
    pub tables: Vec<Table>,
}

impl Schema {
    pub fn table(&self, name: &str) -> Option<&Table> {
        self.tables.iter().find(|t| t.name == name)
    }

    pub fn load(conn: &Connection) -> AppResult<Self> {
        let names: Vec<String> = conn
            .prepare(
                "SELECT name FROM sqlite_master WHERE type = 'table'
                   AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'sync_%' ORDER BY name",
            )?
            .query_map([], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        let mut tables = Vec::new();
        for name in names {
            let columns: Vec<String> = conn
                .prepare(&format!("SELECT name FROM pragma_table_info('{name}')"))?
                .query_map([], |r| r.get(0))?
                .collect::<Result<_, _>>()?;
            let has = |c: &str| columns.iter().any(|x| x == c);
            if !(has("id") && has("updated_at") && has("version") && has("device_id") && has("deleted_at")) {
                continue;
            }
            let refs: Vec<(String, String)> = conn
                .prepare(&format!("SELECT \"from\", \"table\" FROM pragma_foreign_key_list('{name}')"))?
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<Result<_, _>>()?;
            let mut uniques = Vec::new();
            let indexes: Vec<(String, String)> = conn
                .prepare(&format!("SELECT name, origin FROM pragma_index_list('{name}') WHERE \"unique\" = 1"))?
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<Result<_, _>>()?;
            for (index, origin) in indexes {
                if origin == "pk" {
                    continue;
                }
                let cols: Vec<(String, Option<String>)> = conn
                    .prepare(&format!("SELECT name, coll FROM pragma_index_xinfo('{index}') WHERE key = 1 ORDER BY seqno"))?
                    .query_map([], |r| Ok((r.get::<_, Option<String>>(0)?, r.get::<_, Option<String>>(1)?)))?
                    .filter_map(|r| r.ok())
                    .filter_map(|(c, coll)| c.map(|c| (c, coll.filter(|x| x != "BINARY"))))
                    .collect();
                if cols.is_empty() || cols.iter().any(|(c, _)| c == "id") {
                    continue;
                }
                let sql: Option<String> = conn
                    .query_row("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?1", [&index], |r| r.get(0))
                    .optional()?
                    .flatten();
                let live_only = sql.map(|s| s.to_ascii_lowercase().contains("where deleted_at is null")).unwrap_or(false);
                uniques.push(Unique { cols, live_only });
            }
            tables.push(Table { name, columns, refs, uniques });
        }
        let names: BTreeSet<String> = tables.iter().map(|t| t.name.clone()).collect();
        for t in &mut tables {
            t.refs.retain(|(_, p)| names.contains(p));
        }
        Ok(Self { tables: topo(tables) })
    }
}

/// Parents before children (self references and cycles fall back to name order).
fn topo(mut rest: Vec<Table>) -> Vec<Table> {
    let mut out: Vec<Table> = Vec::new();
    while !rest.is_empty() {
        let placed: BTreeSet<String> = out.iter().map(|t| t.name.clone()).collect();
        let pos = rest
            .iter()
            .position(|t| t.refs.iter().all(|(_, p)| p == &t.name || placed.contains(p)))
            .unwrap_or(0);
        out.push(rest.remove(pos));
    }
    out
}

fn to_json(v: SqlValue) -> Value {
    match v {
        SqlValue::Null => Value::Null,
        SqlValue::Integer(i) => Value::from(i),
        SqlValue::Real(f) => serde_json::Number::from_f64(f).map(Value::Number).unwrap_or(Value::Null),
        SqlValue::Text(s) => Value::String(s),
        SqlValue::Blob(b) => serde_json::json!({ "$b64": base64::Engine::encode(&base64::engine::general_purpose::STANDARD, b) }),
    }
}

fn to_sql(v: &Value) -> SqlValue {
    match v {
        Value::Null => SqlValue::Null,
        Value::Bool(b) => SqlValue::Integer(*b as i64),
        Value::Number(n) => match n.as_i64() {
            Some(i) => SqlValue::Integer(i),
            None => SqlValue::Real(n.as_f64().unwrap_or(0.0)),
        },
        Value::String(s) => SqlValue::Text(s.clone()),
        Value::Object(o) => match o.get("$b64").and_then(|b| b.as_str()) {
            Some(b) => base64::Engine::decode(&base64::engine::general_purpose::STANDARD, b)
                .map(SqlValue::Blob)
                .unwrap_or(SqlValue::Null),
            None => SqlValue::Text(v.to_string()),
        },
        Value::Array(_) => SqlValue::Text(v.to_string()),
    }
}

pub fn read_row(conn: &Connection, t: &Table, id: &str) -> AppResult<Option<Row>> {
    let cols = t.columns.iter().map(|c| format!("\"{c}\"")).collect::<Vec<_>>().join(", ");
    let mut stmt = conn.prepare(&format!("SELECT {cols} FROM \"{}\" WHERE id = ?1", t.name))?;
    let row = stmt
        .query_row([id], |r| {
            let mut out = Row::new();
            for (i, c) in t.columns.iter().enumerate() {
                out.insert(c.clone(), to_json(r.get::<_, SqlValue>(i)?));
            }
            Ok(out)
        })
        .optional()?;
    Ok(row)
}

/// Every row of every synced table, deleted ones included (they carry the deletion).
pub fn all_rows(conn: &Connection, schema: &Schema) -> AppResult<Vec<(String, Row)>> {
    let mut out = Vec::new();
    for t in &schema.tables {
        let ids: Vec<String> = conn
            .prepare(&format!("SELECT id FROM \"{}\" ORDER BY id", t.name))?
            .query_map([], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        for id in ids {
            if let Some(r) = read_row(conn, t, &id)? {
                out.push((t.name.clone(), r));
            }
        }
    }
    Ok(out)
}

/// Rows that changed here and were not sent yet, oldest change first, at most `limit`.
pub struct Outgoing {
    pub rows: Vec<(String, Row)>,
    /// (table, id, last change seq) to mark as sent once the file is stored.
    pub marks: Vec<(String, String, i64)>,
}

pub fn pending_count(conn: &Connection) -> AppResult<i64> {
    Ok(conn.query_row(
        "SELECT COUNT(*) FROM (SELECT 1 FROM sync_changes WHERE synced_at IS NULL GROUP BY entity, entity_id)",
        [],
        |r| r.get(0),
    )?)
}

pub fn outgoing(conn: &Connection, schema: &Schema, limit: usize) -> AppResult<Outgoing> {
    let pending: Vec<(String, String, i64)> = conn
        .prepare(
            "SELECT entity, entity_id, MAX(seq) FROM sync_changes WHERE synced_at IS NULL
              GROUP BY entity, entity_id ORDER BY MIN(seq) LIMIT ?1",
        )?
        .query_map([limit as i64], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;
    let mut rows = Vec::new();
    for (entity, id, _) in &pending {
        if let Some(t) = schema.table(entity) {
            if let Some(r) = read_row(conn, t, id)? {
                rows.push((entity.clone(), r));
            }
        }
    }
    Ok(Outgoing { rows, marks: pending })
}

pub fn mark_sent(conn: &mut Connection, marks: &[(String, String, i64)], now: i64) -> AppResult<()> {
    let tx = conn.transaction()?;
    {
        let mut stmt = tx.prepare(
            "UPDATE sync_changes SET synced_at = ?1 WHERE synced_at IS NULL AND entity = ?2 AND entity_id = ?3 AND seq <= ?4",
        )?;
        for (entity, id, seq) in marks {
            stmt.execute(params![now, entity, id, seq])?;
        }
    }
    tx.commit()?;
    Ok(())
}

/// The order of two versions of a row: the later write wins.
fn key(r: &Row) -> Option<(i64, i64, String)> {
    Some((
        r.get("updated_at")?.as_i64()?,
        r.get("version")?.as_i64()?,
        r.get("device_id").and_then(|d| d.as_str()).unwrap_or("").to_string(),
    ))
}

/// Keeps, per (table, id), only the version that would win.
pub fn newest(rows: impl IntoIterator<Item = (String, Row)>) -> Vec<(String, Row)> {
    let mut best: HashMap<(String, String), Row> = HashMap::new();
    for (t, r) in rows {
        let Some(id) = r.get("id").and_then(|v| v.as_str()).map(str::to_string) else { continue };
        let Some(k) = key(&r) else { continue };
        match best.get(&(t.clone(), id.clone())) {
            Some(cur) if key(cur).is_some_and(|c| c >= k) => {}
            _ => {
                best.insert((t, id), r);
            }
        }
    }
    best.into_iter().map(|((t, _), r)| (t, r)).collect()
}

#[derive(Debug, Default, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Applied {
    /// Rows written here.
    pub rows: usize,
    /// Tables that changed, for the interface to refresh.
    pub tables: BTreeSet<String>,
    /// Rows that collided with one of this device and were joined.
    pub merged: usize,
}

/// Columns that say when and where a row was written, never merged field by field.
const BOOKKEEPING: [&str; 6] = ["id", "created_at", "updated_at", "deleted_at", "version", "device_id"];

fn is_empty(v: &Value) -> bool {
    match v {
        Value::Null => true,
        Value::String(s) => {
            let t = s.trim();
            t.is_empty() || t == "[]" || t == "{}"
        }
        _ => false,
    }
}

/// Copies into `target` every field it has empty and `source` has filled. Returns the columns copied.
fn fill_empty(target: &mut Row, source: &Row) -> Vec<String> {
    let mut filled = Vec::new();
    for (c, v) in source {
        if BOOKKEEPING.contains(&c.as_str()) || is_empty(v) {
            continue;
        }
        if target.get(c).is_some_and(is_empty) {
            target.insert(c.clone(), v.clone());
            filled.push(c.clone());
        }
    }
    filled
}

fn has_unsent(tx: &Connection, entity: &str, id: &str) -> AppResult<bool> {
    Ok(tx
        .query_row(
            "SELECT 1 FROM sync_changes WHERE synced_at IS NULL AND entity = ?1 AND entity_id = ?2 LIMIT 1",
            [entity, id],
            |_| Ok(()),
        )
        .optional()?
        .is_some())
}

fn update_columns(tx: &Connection, t: &Table, id: &str, row: &Row, cols: &[String]) -> AppResult<()> {
    let sets = cols.iter().map(|c| format!("\"{c}\" = ?")).collect::<Vec<_>>().join(", ");
    let mut vals: Vec<SqlValue> = cols.iter().map(|c| to_sql(row.get(c).unwrap_or(&Value::Null))).collect();
    vals.push(SqlValue::Text(id.to_string()));
    tx.execute(&format!("UPDATE \"{}\" SET {sets} WHERE id = ?", t.name), params_from_iter(vals.iter()))?;
    Ok(())
}

fn set_remote_flag(tx: &Connection, on: bool) -> AppResult<()> {
    if on {
        tx.execute("INSERT OR REPLACE INTO sync_metadata (key, value) VALUES ('applying_remote', '1')", [])?;
    } else {
        tx.execute("DELETE FROM sync_metadata WHERE key = 'applying_remote'", [])?;
    }
    Ok(())
}

fn merged_into(tx: &Connection, entity: &str, id: &str) -> AppResult<Option<String>> {
    let mut cur = id.to_string();
    let mut found = None;
    for _ in 0..16 {
        let next: Option<String> = tx
            .query_row("SELECT to_id FROM sync_merges WHERE entity = ?1 AND from_id = ?2", [entity, &cur], |r| r.get(0))
            .optional()?;
        match next {
            Some(n) if n != cur => {
                found = Some(n.clone());
                cur = n;
            }
            _ => break,
        }
    }
    Ok(found)
}

fn remember_merge(tx: &Connection, entity: &str, from: &str, to: &str, now: i64) -> AppResult<()> {
    tx.execute(
        "INSERT OR REPLACE INTO sync_merges (entity, from_id, to_id, created_at) VALUES (?1, ?2, ?3, ?4)",
        params![entity, from, to, now],
    )?;
    Ok(())
}

/// Live rows of `t`, other than `id`, that a live row with these values would collide with.
fn collisions(tx: &Connection, t: &Table, row: &Row, id: &str) -> AppResult<Vec<String>> {
    let alive = row.get("deleted_at").map_or(true, |v| v.is_null());
    let mut out = Vec::new();
    for u in &t.uniques {
        if u.live_only && !alive {
            continue;
        }
        let mut vals = Vec::new();
        let mut cond = Vec::new();
        let mut has_null = false;
        for (c, coll) in &u.cols {
            let v = row.get(c).map(to_sql).unwrap_or(SqlValue::Null);
            if v == SqlValue::Null {
                has_null = true;
                break;
            }
            vals.push(v);
            cond.push(match coll {
                Some(coll) => format!("\"{c}\" = ? COLLATE {coll}"),
                None => format!("\"{c}\" = ?"),
            });
        }
        if has_null {
            continue;
        }
        vals.push(SqlValue::Text(id.to_string()));
        let live = if u.live_only { " AND deleted_at IS NULL" } else { "" };
        let sql = format!("SELECT id FROM \"{}\" WHERE {} AND id <> ?{live}", t.name, cond.join(" AND "));
        let ids: Vec<String> =
            tx.prepare(&sql)?.query_map(params_from_iter(vals.iter()), |r| r.get(0))?.collect::<Result<_, _>>()?;
        for i in ids {
            if !out.contains(&i) {
                out.push(i);
            }
        }
    }
    Ok(out)
}

/// Soft-deletes a row of this device as a local write (sent like any other).
fn retire_local(tx: &Connection, t: &Table, id: &str, me: &str, now: i64) -> AppResult<()> {
    set_remote_flag(tx, false)?;
    tx.execute(
        &format!(
            "UPDATE \"{}\" SET deleted_at = ?1, updated_at = MAX(updated_at + 1, ?1), version = version + 1, device_id = ?2 WHERE id = ?3",
            t.name
        ),
        params![now, me, id],
    )?;
    set_remote_flag(tx, true)?;
    Ok(())
}

/// Points rows that reference `from` in `parent` at `to`, as local writes.
/// A row that would then collide with another is retired instead.
fn repoint_children(tx: &Connection, schema: &Schema, parent: &str, from: &str, to: &str, me: &str, now: i64) -> AppResult<usize> {
    let mut merged = 0;
    for t in &schema.tables {
        for (col, p) in &t.refs {
            if p != parent {
                continue;
            }
            let ids: Vec<String> = tx
                .prepare(&format!("SELECT id FROM \"{}\" WHERE \"{col}\" = ?1", t.name))?
                .query_map([from], |r| r.get(0))?
                .collect::<Result<_, _>>()?;
            for id in ids {
                let Some(mut row) = read_row(tx, t, &id)? else { continue };
                row.insert(col.clone(), Value::String(to.to_string()));
                let hits = collisions(tx, t, &row, &id)?;
                if let Some(keep) = hits.first() {
                    retire_local(tx, t, &id, me, now)?;
                    remember_merge(tx, &t.name, &id, keep, now)?;
                    merged += 1;
                    continue;
                }
                set_remote_flag(tx, false)?;
                tx.execute(
                    &format!(
                        "UPDATE \"{}\" SET \"{col}\" = ?1, updated_at = MAX(updated_at + 1, ?2), version = version + 1, device_id = ?3 WHERE id = ?4",
                        t.name
                    ),
                    params![to, now, me, id],
                )?;
                set_remote_flag(tx, true)?;
            }
        }
    }
    Ok(merged)
}

/// Applies rows that came from other devices, in one transaction.
pub fn apply(conn: &mut Connection, schema: &Schema, me: &str, incoming: Vec<(String, Row)>, now: i64) -> AppResult<Applied> {
    let mut by_table: HashMap<String, Vec<Row>> = HashMap::new();
    for (t, r) in newest(incoming) {
        by_table.entry(t).or_default().push(r);
    }
    let mut report = Applied::default();
    let tx = conn.transaction()?;
    tx.execute_batch("PRAGMA defer_foreign_keys = ON")?;
    set_remote_flag(&tx, true)?;
    let mut losers: Vec<(String, String, String)> = Vec::new();
    for t in &schema.tables {
        let Some(rows) = by_table.remove(&t.name) else { continue };
        let mut rows = rows;
        rows.sort_by(|a, b| a.get("id").and_then(|v| v.as_str()).cmp(&b.get("id").and_then(|v| v.as_str())));
        for mut row in rows {
            row.retain(|c, _| t.columns.contains(c));
            let Some(id) = row.get("id").and_then(|v| v.as_str()).map(str::to_string) else { continue };
            let Some(k) = key(&row) else { continue };
            // References to rows that were joined into another.
            for (col, parent) in &t.refs {
                if let Some(Value::String(v)) = row.get(col) {
                    if let Some(to) = merged_into(&tx, parent, v)? {
                        row.insert(col.clone(), Value::String(to));
                    }
                }
            }
            let local = read_row(&tx, t, &id)?;
            // Two edits of the same row that never saw each other (typically the
            // creator profile, filled on the phone and on the computer before the
            // first sync): the newer one wins, but a field it left empty keeps what
            // the other side wrote, so nothing already typed is lost.
            let concurrent = local.is_some() && has_unsent(&tx, &t.name, &id)?;
            if let Some(lk) = local.as_ref().and_then(key) {
                if lk >= k {
                    if concurrent {
                        let mut mine = local.clone().unwrap_or_default();
                        let filled = fill_empty(&mut mine, &row);
                        if !filled.is_empty() {
                            update_columns(&tx, t, &id, &mine, &filled)?;
                            report.rows += 1;
                            report.tables.insert(t.name.clone());
                        }
                    }
                    continue;
                }
                if concurrent && !fill_empty(&mut row, local.as_ref().unwrap()).is_empty() {
                    // The joined row must win on the other device too: it goes back
                    // with the pending local change, one millisecond newer.
                    let at = k.0.max(lk.0) + 1;
                    row.insert("updated_at".into(), Value::from(at));
                    row.insert("version".into(), Value::from(k.1.max(lk.1) + 1));
                    row.insert("device_id".into(), Value::String(me.to_string()));
                }
            }
            for other in collisions(&tx, t, &row, &id)? {
                if id < other {
                    // The arriving row is older: it stays, this device's row goes.
                    retire_local(&tx, t, &other, me, now)?;
                    remember_merge(&tx, &t.name, &other, &id, now)?;
                    losers.push((t.name.clone(), other, id.clone()));
                } else {
                    // Kept as deleted, as the other device will do once it sees ours.
                    row.insert("deleted_at".into(), row.get("updated_at").cloned().unwrap_or(Value::from(now)));
                    remember_merge(&tx, &t.name, &id, &other, now)?;
                    report.merged += 1;
                    break;
                }
                report.merged += 1;
            }
            let cols: Vec<&String> = row.keys().collect();
            let names = cols.iter().map(|c| format!("\"{c}\"")).collect::<Vec<_>>().join(", ");
            let marks = vec!["?"; cols.len()].join(", ");
            let sets = cols
                .iter()
                .filter(|c| c.as_str() != "id")
                .map(|c| format!("\"{c}\" = excluded.\"{c}\""))
                .collect::<Vec<_>>()
                .join(", ");
            let sql = format!("INSERT INTO \"{}\" ({names}) VALUES ({marks}) ON CONFLICT(id) DO UPDATE SET {sets}", t.name);
            let vals: Vec<SqlValue> = row.values().map(to_sql).collect();
            tx.execute(&sql, params_from_iter(vals.iter()))?;
            report.rows += 1;
            report.tables.insert(t.name.clone());
        }
    }
    for (table, from, to) in losers {
        report.merged += repoint_children(&tx, schema, &table, &from, &to, me, now)?;
    }
    set_remote_flag(&tx, false)?;
    tx.commit().map_err(|e| AppError::Other(format!("as alterações recebidas não puderam ser gravadas: {e}")))?;
    Ok(report)
}

// ─── Local sync state (sync_metadata, never sent) ────────────────────────────

pub fn meta(conn: &Connection, key: &str) -> AppResult<Option<String>> {
    Ok(conn.query_row("SELECT value FROM sync_metadata WHERE key = ?1", [key], |r| r.get(0)).optional()?.flatten())
}

pub fn set_meta(conn: &Connection, key: &str, value: Option<&str>) -> AppResult<()> {
    match value {
        Some(v) => conn.execute("INSERT OR REPLACE INTO sync_metadata (key, value) VALUES (?1, ?2)", [key, v])?,
        None => conn.execute("DELETE FROM sync_metadata WHERE key = ?1", [key])?,
    };
    Ok(())
}

pub fn device_id(conn: &Connection) -> AppResult<Option<String>> {
    meta(conn, "device_id")
}

/// The last file of each device already applied here.
pub fn cursors(conn: &Connection) -> AppResult<BTreeMap<String, u64>> {
    let rows: Vec<(String, Option<String>)> = conn
        .prepare("SELECT key, value FROM sync_metadata WHERE key LIKE 'sync.cursor.%'")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    Ok(rows
        .into_iter()
        .filter_map(|(k, v)| Some((k.strip_prefix("sync.cursor.")?.to_string(), v?.parse().ok()?)))
        .collect())
}

pub fn set_cursor(conn: &Connection, device: &str, n: u64) -> AppResult<()> {
    set_meta(conn, &format!("sync.cursor.{device}"), Some(&n.to_string()))
}

/// Forgets what was exchanged (a new device in the same folder, or another account).
pub fn reset_exchange(conn: &Connection) -> AppResult<()> {
    conn.execute(
        "DELETE FROM sync_metadata WHERE key LIKE 'sync.cursor.%' OR key IN ('sync.last_batch', 'sync.last_snapshot')",
        [],
    )?;
    conn.execute("UPDATE sync_changes SET synced_at = NULL WHERE synced_at IS NOT NULL", [])?;
    Ok(())
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::database::{migrations, register_functions};

    pub fn db(device: &str) -> Connection {
        let mut c = Connection::open_in_memory().unwrap();
        register_functions(&c).unwrap();
        c.execute_batch("PRAGMA foreign_keys = ON").unwrap();
        migrations::apply_pending(&mut c).unwrap();
        c.execute("INSERT INTO sync_metadata (key, value) VALUES ('device_id', ?1)", [device]).unwrap();
        c
    }

    pub fn tag(c: &Connection, id: &str, name: &str, at: i64, device: &str) {
        c.execute(
            "INSERT INTO tags (id, name, created_at, updated_at, device_id) VALUES (?1, ?2, ?3, ?3, ?4)",
            params![id, name, at, device],
        )
        .unwrap();
    }

    pub fn idea(c: &Connection, id: &str, title: &str, at: i64, device: &str) {
        c.execute(
            "INSERT INTO ideas (id, title, created_at, updated_at, device_id) VALUES (?1, ?2, ?3, ?3, ?4)",
            params![id, title, at, device],
        )
        .unwrap();
    }

    fn send(c: &mut Connection) -> Vec<(String, Row)> {
        let s = Schema::load(c).unwrap();
        let out = outgoing(c, &s, 10_000).unwrap();
        mark_sent(c, &out.marks, 1).unwrap();
        out.rows
    }

    fn recv(c: &mut Connection, me: &str, rows: Vec<(String, Row)>) -> Applied {
        let s = Schema::load(c).unwrap();
        apply(c, &s, me, rows, 10_000).unwrap()
    }

    #[test]
    fn schema_finds_synced_tables_parents_first() {
        let c = db("a");
        let s = Schema::load(&c).unwrap();
        let pos = |n: &str| s.tables.iter().position(|t| t.name == n).unwrap_or_else(|| panic!("{n} missing"));
        assert!(pos("ideas") < pos("idea_tags"));
        assert!(pos("tags") < pos("idea_tags"));
        assert!(pos("content_items") < pos("tasks"));
        assert!(s.table("user_settings").is_none());
        assert!(s.table("sync_changes").is_none());
        let tags = s.table("tags").unwrap();
        assert_eq!(tags.uniques.len(), 1);
        assert_eq!(tags.uniques[0].cols[0].1.as_deref(), Some("NOCASE"));
        assert!(tags.uniques[0].live_only);
    }

    #[test]
    fn a_new_row_travels_and_is_not_sent_back() {
        let mut a = db("a");
        let mut b = db("b");
        idea(&a, "01", "Vídeo sobre Lisboa", 100, "a");
        let rows = send(&mut a);
        assert_eq!(rows.len(), 1);
        assert_eq!(pending_count(&a).unwrap(), 0);
        let r = recv(&mut b, "b", rows);
        assert_eq!(r.rows, 1);
        assert!(r.tables.contains("ideas"));
        let title: String = b.query_row("SELECT title FROM ideas WHERE id = '01'", [], |r| r.get(0)).unwrap();
        assert_eq!(title, "Vídeo sobre Lisboa");
        assert_eq!(pending_count(&b).unwrap(), 0, "applied rows are not logged as local changes");
        assert_eq!(meta(&b, "applying_remote").unwrap(), None);
    }

    #[test]
    fn concurrent_edits_keep_the_fields_each_side_filled() {
        let mut pc = db("pc");
        let mut phone = db("phone");
        // Profile filled on both devices before the first sync, different fields.
        pc.execute(
            "INSERT INTO creator_profiles (id, main_niche, audience, created_at, updated_at, device_id)
             VALUES ('creator-profile', 'Culinária', '', 100, 100, 'pc')",
            [],
        )
        .unwrap();
        phone
            .execute(
                "INSERT INTO creator_profiles (id, main_niche, audience, created_at, updated_at, device_id)
                 VALUES ('creator-profile', '', 'Mães que trabalham fora', 200, 200, 'phone')",
                [],
            )
            .unwrap();
        // The computer sends first; the phone (newer) keeps its audience and gains the niche.
        let from_pc = send(&mut pc);
        recv(&mut phone, "phone", from_pc);
        let from_phone = send(&mut phone);
        recv(&mut pc, "pc", from_phone);
        for c in [&pc, &phone] {
            let (n, a): (String, String) = c
                .query_row("SELECT main_niche, audience FROM creator_profiles", [], |r| Ok((r.get(0)?, r.get(1)?)))
                .unwrap();
            assert_eq!((n.as_str(), a.as_str()), ("Culinária", "Mães que trabalham fora"));
        }
    }

    #[test]
    fn an_older_concurrent_edit_fills_the_newer_one_and_goes_back() {
        let mut pc = db("pc");
        let mut phone = db("phone");
        pc.execute(
            "INSERT INTO creator_profiles (id, main_niche, audience, created_at, updated_at, device_id)
             VALUES ('creator-profile', 'Culinária', '', 300, 300, 'pc')",
            [],
        )
        .unwrap();
        phone
            .execute(
                "INSERT INTO creator_profiles (id, main_niche, audience, created_at, updated_at, device_id)
                 VALUES ('creator-profile', '', 'Mães que trabalham fora', 200, 200, 'phone')",
                [],
            )
            .unwrap();
        // The newer computer row arrives on the phone, which never sent its own.
        let from_pc = send(&mut pc);
        recv(&mut phone, "phone", from_pc);
        let from_phone = send(&mut phone);
        assert_eq!(from_phone.len(), 1, "the joined row goes back");
        recv(&mut pc, "pc", from_phone);
        for c in [&pc, &phone] {
            let (n, a): (String, String) = c
                .query_row("SELECT main_niche, audience FROM creator_profiles", [], |r| Ok((r.get(0)?, r.get(1)?)))
                .unwrap();
            assert_eq!((n.as_str(), a.as_str()), ("Culinária", "Mães que trabalham fora"));
        }
    }

    #[test]
    fn the_later_write_wins_both_ways() {
        let mut a = db("a");
        let mut b = db("b");
        idea(&a, "01", "Original", 100, "a");
        let first = send(&mut a);
        recv(&mut b, "b", first);
        a.execute("UPDATE ideas SET title = 'No celular', updated_at = 200, version = 2, device_id = 'a' WHERE id = '01'", []).unwrap();
        b.execute("UPDATE ideas SET title = 'No computador', updated_at = 300, version = 2, device_id = 'b' WHERE id = '01'", []).unwrap();
        let from_a = send(&mut a);
        let from_b = send(&mut b);
        assert_eq!(recv(&mut b, "b", from_a).rows, 0, "older write is ignored");
        assert_eq!(recv(&mut a, "a", from_b).rows, 1);
        for c in [&a, &b] {
            let t: String = c.query_row("SELECT title FROM ideas WHERE id = '01'", [], |r| r.get(0)).unwrap();
            assert_eq!(t, "No computador");
        }
    }

    #[test]
    fn deletion_travels_as_a_soft_delete() {
        let mut a = db("a");
        let mut b = db("b");
        idea(&a, "01", "Some", 100, "a");
        let rows = send(&mut a);
        recv(&mut b, "b", rows);
        a.execute("UPDATE ideas SET deleted_at = 150, updated_at = 150, version = 2 WHERE id = '01'", []).unwrap();
        let rows = send(&mut a);
        recv(&mut b, "b", rows);
        let (n, del): (i64, Option<i64>) =
            b.query_row("SELECT COUNT(*), MAX(deleted_at) FROM ideas", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert_eq!((n, del), (1, Some(150)), "the row is kept, marked deleted");
    }

    #[test]
    fn children_arriving_with_parents_in_any_order() {
        let mut a = db("a");
        let mut b = db("b");
        idea(&a, "01", "Ideia", 100, "a");
        tag(&a, "02", "viagem", 100, "a");
        a.execute("INSERT INTO idea_tags (id, idea_id, tag_id, created_at, updated_at, device_id) VALUES ('03', '01', '02', 100, 100, 'a')", []).unwrap();
        let mut rows = send(&mut a);
        rows.reverse();
        assert_eq!(recv(&mut b, "b", rows).rows, 3);
        let n: i64 = b.query_row("SELECT COUNT(*) FROM idea_tags", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 1);
    }

    #[test]
    fn upsert_does_not_cascade_children_away() {
        let mut a = db("a");
        let mut b = db("b");
        idea(&a, "01", "Ideia", 100, "a");
        tag(&a, "02", "viagem", 100, "a");
        a.execute("INSERT INTO idea_tags (id, idea_id, tag_id, created_at, updated_at, device_id) VALUES ('03', '01', '02', 100, 100, 'a')", []).unwrap();
        let rows = send(&mut a);
        recv(&mut b, "b", rows);
        a.execute("UPDATE ideas SET title = 'Outra', updated_at = 200, version = 2 WHERE id = '01'", []).unwrap();
        let rows = send(&mut a);
        recv(&mut b, "b", rows);
        let n: i64 = b.query_row("SELECT COUNT(*) FROM idea_tags WHERE deleted_at IS NULL", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 1);
    }

    #[test]
    fn same_tag_created_on_two_devices_ends_as_one_everywhere() {
        let mut a = db("a");
        let mut b = db("b");
        // a's tag is older (lower UUIDv7): it is the one kept.
        tag(&a, "0100", "Viagem", 100, "a");
        tag(&b, "0200", "viagem", 110, "b");
        idea(&b, "0300", "Roteiro", 110, "b");
        b.execute(
            "INSERT INTO idea_tags (id, idea_id, tag_id, created_at, updated_at, device_id) VALUES ('0400', '0300', '0200', 110, 110, 'b')",
            [],
        )
        .unwrap();
        let from_a = send(&mut a);
        let from_b = send(&mut b);

        // b receives the older tag: b's own tag is retired and its idea now points at a's.
        let r = recv(&mut b, "b", from_a);
        assert!(r.merged >= 1);
        let live: Vec<String> = b
            .prepare("SELECT id FROM tags WHERE deleted_at IS NULL")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(live, vec!["0100".to_string()]);
        let tag_of: String = b.query_row("SELECT tag_id FROM idea_tags WHERE id = '0400'", [], |r| r.get(0)).unwrap();
        assert_eq!(tag_of, "0100");
        assert!(pending_count(&b).unwrap() >= 2, "the retirement and the move are sent on");

        // a receives b's first batch (newer tag still live there at the time).
        recv(&mut a, "a", from_b);
        let tag_of: String = a.query_row("SELECT tag_id FROM idea_tags WHERE id = '0400'", [], |r| r.get(0)).unwrap();
        assert_eq!(tag_of, "0100", "the link is moved to the kept tag on arrival");
        let live: i64 = a.query_row("SELECT COUNT(*) FROM tags WHERE deleted_at IS NULL", [], |r| r.get(0)).unwrap();
        assert_eq!(live, 1);

        // And b's follow-up changes settle a without new conflicts.
        let follow = send(&mut b);
        recv(&mut a, "a", follow);
        let a_tags: Vec<(String, Option<i64>)> = a
            .prepare("SELECT id, deleted_at FROM tags ORDER BY id")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(a_tags[0], ("0100".to_string(), None));
        assert!(a_tags[1].1.is_some());
    }

    #[test]
    fn unknown_columns_and_tables_are_ignored() {
        let mut b = db("b");
        let mut row = Row::new();
        for (k, v) in [("id", Value::from("01")), ("title", Value::from("Nova")), ("created_at", Value::from(1)), ("updated_at", Value::from(1)), ("version", Value::from(1)), ("device_id", Value::from("a")), ("coluna_futura", Value::from("x"))] {
            row.insert(k.into(), v);
        }
        let r = recv(&mut b, "b", vec![("ideas".into(), row.clone()), ("tabela_futura".into(), row)]);
        assert_eq!(r.rows, 1);
    }

    #[test]
    fn reset_exchange_resends_everything() {
        let mut a = db("a");
        idea(&a, "01", "x", 1, "a");
        send(&mut a);
        set_cursor(&a, "b", 4).unwrap();
        reset_exchange(&a).unwrap();
        assert!(cursors(&a).unwrap().is_empty());
        assert_eq!(pending_count(&a).unwrap(), 1);
    }
}
