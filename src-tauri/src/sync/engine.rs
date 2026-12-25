//! The database side of sync: what to send, and how rows from other devices
//! are applied. No network here, so all of it runs in tests against real
//! SQLite files.
//!
//! Rules (docs/adr/0016-sincronizacao.md):
//!   * a row is sent whole, as it is now, once the change log says it changed;
//!   * a row written after seeing the other device's version replaces it; two
//!     versions that never saw each other (version vectors, 0.16) are merged
//!     field by field, so nothing either side wrote is lost (`merge_rows`);
//!   * rows from versions before 0.16: the newer wins (updated_at, version,
//!     device_id), and fields it left empty keep the other side's value;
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
            if let Some(mut r) = read_row(conn, t, &id)? {
                let clock = load_clock(conn, &t.name, &id)?;
                if !clock.is_empty() {
                    r.insert(CLOCK_KEY.into(), clock_json(&clock));
                }
                out.push((t.name.clone(), r));
            }
        }
    }
    out.extend(settings_rows(conn, None)?);
    Ok(out)
}

/// Rows that changed here and were not sent yet, oldest change first, at most `limit`.
pub struct Outgoing {
    pub rows: Vec<(String, Row)>,
    /// (table, id, last change seq) to mark as sent once the file is stored.
    pub marks: Vec<(String, String, i64)>,
    /// The newest shared setting in `rows`, to remember once the file is stored.
    pub settings_upto: Option<i64>,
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
    let me = device_id(conn)?.unwrap_or_default();
    let mut rows = Vec::new();
    for (entity, id, _) in &pending {
        if let Some(t) = schema.table(entity) {
            if let Some(mut r) = read_row(conn, t, id)? {
                // A new local version: this device's counter goes up by one.
                let mut clock = load_clock(conn, entity, id)?;
                *clock.entry(me.clone()).or_insert(0) += 1;
                save_clock(conn, entity, id, &clock)?;
                r.insert(CLOCK_KEY.into(), clock_json(&clock));
                rows.push((entity.clone(), r));
            }
        }
    }
    let settings = settings_rows(conn, meta(conn, SETTINGS_SENT)?.and_then(|v| v.parse().ok()))?;
    let settings_upto = settings.iter().filter_map(|(_, r)| r.get("updated_at").and_then(|v| v.as_i64())).max();
    rows.extend(settings);
    Ok(Outgoing { rows, marks: pending, settings_upto })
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

// ─── Version vectors (0.16) ──────────────────────────────────────────────────
//
// Every row carries, in the files, what its writer knew of its history: a
// counter per device (`_vv`). Comparing two of them says whether one edit was
// made after seeing the other (the newer simply replaces) or without seeing it
// (both are kept: merged field by field, see `merge_rows`). The clocks live in
// the local table `sync_clock`; older versions of the app ignore the key.

/// The key of a row's version vector in the files (never a column).
pub const CLOCK_KEY: &str = "_vv";

pub type Clock = BTreeMap<String, u64>;

fn clock_json(c: &Clock) -> Value {
    Value::Object(c.iter().map(|(k, v)| (k.clone(), Value::from(*v))).collect())
}

fn clock_from(v: &Value) -> Option<Clock> {
    let o = v.as_object()?;
    Some(o.iter().filter_map(|(k, v)| Some((k.clone(), v.as_u64()?))).collect())
}

pub fn load_clock(conn: &Connection, entity: &str, id: &str) -> AppResult<Clock> {
    let text: Option<String> = conn
        .query_row("SELECT vv FROM sync_clock WHERE entity = ?1 AND entity_id = ?2", [entity, id], |r| r.get(0))
        .optional()?;
    Ok(text
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .and_then(|v| clock_from(&v))
        .unwrap_or_default())
}

fn save_clock(conn: &Connection, entity: &str, id: &str, c: &Clock) -> AppResult<()> {
    conn.execute(
        "INSERT INTO sync_clock (entity, entity_id, vv) VALUES (?1, ?2, ?3)
         ON CONFLICT(entity, entity_id) DO UPDATE SET vv = excluded.vv",
        params![entity, id, clock_json(c).to_string()],
    )?;
    Ok(())
}

fn join(a: &Clock, b: &Clock) -> Clock {
    let mut out = a.clone();
    for (k, v) in b {
        let e = out.entry(k.clone()).or_insert(0);
        *e = (*e).max(*v);
    }
    out
}

#[derive(Debug, PartialEq, Eq)]
enum Seen {
    /// `a` has seen everything `b` has (or both are the same).
    Covers,
    /// `b` has seen more than `a`.
    Behind,
    /// Neither saw the other's last edit.
    Concurrent,
}

fn compare(a: &Clock, b: &Clock) -> Seen {
    let keys: BTreeSet<&String> = a.keys().chain(b.keys()).collect();
    let (mut more, mut less) = (false, false);
    for k in keys {
        let (x, y) = (a.get(k).copied().unwrap_or(0), b.get(k).copied().unwrap_or(0));
        more |= x > y;
        less |= x < y;
    }
    match (more, less) {
        (_, false) => Seen::Covers,
        (false, true) => Seen::Behind,
        (true, true) => Seen::Concurrent,
    }
}

// ─── Field-by-field merge of two concurrent edits (0.16) ─────────────────────

/// Long texts the person writes: when both devices wrote something different,
/// both stay, one after the other.
const LONG_TEXT: [&str; 14] = [
    "description",
    "notes",
    "note",
    "script",
    "caption",
    "body",
    "new_script",
    "hypothesis",
    "conclusion",
    "assumptions",
    "approval_note",
    "variable_note",
    "control_note",
    "variant_note",
];

/// The line between the two texts. The same on every device, so merging the
/// merge again changes nothing.
pub const TEXT_JOINT: &str = "\n\n— também escrito no outro aparelho —\n";

/// Fields that are machine state, measurements or derived values: the newer one
/// is kept without asking the person.
const NO_DIFF: [&str; 26] = [
    "status",
    "stage",
    "board_position",
    "checked_at",
    "modified_at",
    "missing",
    "thumb",
    "preview",
    "measurements",
    "retention",
    "hit",
    "ai",
    "inputs",
    "analyses",
    "limitations",
    "applied",
    "context",
    "path",
    "file_path",
    "image_path",
    "ext",
    "theme",
    "columns",
    "headline",
    "sha256",
    "uploader",
];

/// A field both edits filled differently: `kept` stayed in the row.
#[derive(Debug, Clone, PartialEq)]
pub struct Diff {
    pub field: String,
    pub kept: Value,
    pub other: Value,
    pub other_at: i64,
    pub other_device: Option<String>,
}

fn scalar(v: &Value) -> bool {
    matches!(v, Value::String(_) | Value::Number(_) | Value::Bool(_))
}

/// JSON text of a list (tags, networks, checklist steps).
fn as_list(v: &Value) -> Option<Vec<Value>> {
    let s = v.as_str()?.trim();
    if !s.starts_with('[') {
        return None;
    }
    serde_json::from_str(s).ok()
}

/// JSON text of an object of plain values (the @ of each network, metrics).
fn as_map(v: &Value) -> Option<serde_json::Map<String, Value>> {
    let s = v.as_str()?.trim();
    if !s.starts_with('{') {
        return None;
    }
    let m: serde_json::Map<String, Value> = serde_json::from_str(s).ok()?;
    m.values().all(|v| scalar(v) || v.is_null()).then_some(m)
}

fn json_text(v: &impl serde::Serialize) -> Value {
    Value::String(serde_json::to_string(v).unwrap_or_default())
}

fn join_text(newer: &str, older: &str) -> String {
    let (n, o) = (newer.trim(), older.trim());
    if n.contains(o) {
        newer.to_string()
    } else if o.contains(n) {
        older.to_string()
    } else {
        format!("{newer}{TEXT_JOINT}{older}")
    }
}

fn diffable(col: &str, v: &Value, t: &Table) -> bool {
    if NO_DIFF.contains(&col) || col.starts_with('_') || t.refs.iter().any(|(c, _)| c == col) {
        return false;
    }
    match v {
        Value::String(_) => true,
        Value::Number(_) => col.ends_with("_at") || col.ends_with("_on"),
        _ => false,
    }
}

/// Joins two versions of a row that never saw each other, without losing what
/// either side wrote: an empty field takes the other's value; lists are joined;
/// long texts keep both; anything else keeps the newer value and reports the
/// other as a `Diff`. Commutative: both devices reach the same row.
pub fn merge_rows(a: &Row, b: &Row, t: &Table) -> (Row, Vec<Diff>) {
    let (n, o) = if key(a) >= key(b) { (a, b) } else { (b, a) };
    let mut out = n.clone();
    let mut diffs = Vec::new();
    let other_at = o.get("updated_at").and_then(|v| v.as_i64()).unwrap_or(0);
    let other_device = o.get("device_id").and_then(|v| v.as_str()).map(str::to_string);
    for c in &t.columns {
        if BOOKKEEPING.contains(&c.as_str()) {
            continue;
        }
        let nv = n.get(c).cloned().unwrap_or(Value::Null);
        let ov = o.get(c).cloned().unwrap_or(Value::Null);
        if nv == ov || is_empty(&ov) {
            continue;
        }
        if is_empty(&nv) {
            out.insert(c.clone(), ov);
            continue;
        }
        if NO_DIFF.contains(&c.as_str()) {
            // Machine state or a measurement: the newer one, as a whole.
            continue;
        }
        if let (Some(nl), Some(ol)) = (as_list(&nv), as_list(&ov)) {
            let mut all = nl.clone();
            for x in ol {
                if !all.contains(&x) {
                    all.push(x);
                }
            }
            out.insert(c.clone(), json_text(&all));
            continue;
        }
        if let (Some(nm), Some(om)) = (as_map(&nv), as_map(&ov)) {
            let mut merged = nm.clone();
            let mut alternative = nm.clone();
            let mut clash = false;
            for (k, x) in om {
                let mine = nm.get(&k).cloned().unwrap_or(Value::Null);
                if is_empty(&mine) {
                    merged.insert(k.clone(), x.clone());
                    alternative.insert(k, x);
                } else if mine != x && !is_empty(&x) {
                    clash = true;
                    alternative.insert(k, x);
                }
            }
            let merged = json_text(&merged);
            if clash && diffable(c, &merged, t) {
                diffs.push(Diff {
                    field: c.clone(),
                    kept: merged.clone(),
                    other: json_text(&alternative),
                    other_at,
                    other_device: other_device.clone(),
                });
            }
            out.insert(c.clone(), merged);
            continue;
        }
        if let (true, Some(ns), Some(os)) = (LONG_TEXT.contains(&c.as_str()), nv.as_str(), ov.as_str()) {
            out.insert(c.clone(), Value::String(join_text(ns, os)));
            continue;
        }
        if diffable(c, &nv, t) {
            diffs.push(Diff { field: c.clone(), kept: nv, other: ov, other_at, other_device: other_device.clone() });
        }
    }
    (out, diffs)
}

/// Same fields (bookkeeping aside).
fn same_content(a: &Row, b: &Row, t: &Table) -> bool {
    t.columns
        .iter()
        .filter(|c| !BOOKKEEPING.contains(&c.as_str()))
        .all(|c| a.get(c).unwrap_or(&Value::Null) == b.get(c).unwrap_or(&Value::Null))
}

fn remember_diffs(tx: &Connection, entity: &str, id: &str, diffs: &[Diff], now: i64) -> AppResult<()> {
    for d in diffs {
        tx.execute(
            "INSERT OR IGNORE INTO sync_conflicts (entity, entity_id, field, kept, other, other_at, other_device, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![entity, id, d.field, d.kept.to_string(), d.other.to_string(), d.other_at, d.other_device, now],
        )?;
    }
    Ok(())
}

/// Writes `row` over the stored one as an edit of this device (sent like any
/// other), one millisecond newer than both versions it joins.
fn write_merged(tx: &Connection, t: &Table, id: &str, row: &Row, newer_than: [&Row; 2], me: &str) -> AppResult<()> {
    let at = newer_than.iter().filter_map(|r| key(r)).map(|k| k.0).max().unwrap_or(0) + 1;
    let version = newer_than.iter().filter_map(|r| key(r)).map(|k| k.1).max().unwrap_or(0) + 1;
    let mut row = row.clone();
    row.insert("updated_at".into(), Value::from(at));
    row.insert("version".into(), Value::from(version));
    row.insert("device_id".into(), Value::String(me.to_string()));
    let cols: Vec<String> = t.columns.iter().filter(|c| c.as_str() != "id" && row.contains_key(*c)).cloned().collect();
    set_remote_flag(tx, false)?;
    let r = update_columns(tx, t, id, &row, &cols);
    set_remote_flag(tx, true)?;
    r
}

fn mark_row_sent(tx: &Connection, entity: &str, id: &str, now: i64) -> AppResult<()> {
    tx.execute(
        "UPDATE sync_changes SET synced_at = ?1 WHERE synced_at IS NULL AND entity = ?2 AND entity_id = ?3",
        params![now, entity, id],
    )?;
    Ok(())
}

// ─── Shared settings (0.16) ──────────────────────────────────────────────────

/// Settings of the person, not of the device: they travel as `_setting` rows
/// (older versions ignore the unknown table). The theme, notifications,
/// backups, updates, AI choices and the community cache stay per device.
pub const SHARED_SETTINGS: [&str; 12] = [
    "general.weekStartsOn",
    "onboarding.profileDismissed",
    "onboarding.firstStepsDismissed",
    "onboarding.tour",
    "policy.accepted",
    "suggestions.dismissed",
    "nav.allTools",
    "nav.hidden",
    "store.wishlist",
    "community.optIn",
    "community.applied",
    "assistant.context",
];

pub const SETTING_TABLE: &str = "_setting";
const SETTINGS_SENT: &str = "sync.settings_sent";

/// Shared settings changed after `after` (all of them with None).
fn settings_rows(conn: &Connection, after: Option<i64>) -> AppResult<Vec<(String, Row)>> {
    let mut out = Vec::new();
    let mut stmt = conn.prepare("SELECT key, value, updated_at FROM user_settings WHERE updated_at > ?1 ORDER BY key")?;
    let rows = stmt.query_map([after.unwrap_or(i64::MIN)], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?)))?;
    for r in rows {
        let (k, v, at) = r?;
        if !SHARED_SETTINGS.contains(&k.as_str()) {
            continue;
        }
        let mut row = Row::new();
        row.insert("key".into(), Value::String(k));
        row.insert("value".into(), Value::String(v));
        row.insert("updated_at".into(), Value::from(at));
        out.push((SETTING_TABLE.to_string(), row));
    }
    Ok(out)
}

pub fn mark_settings_sent(conn: &Connection, upto: Option<i64>) -> AppResult<()> {
    if let Some(at) = upto {
        let cur: Option<i64> = meta(conn, SETTINGS_SENT)?.and_then(|v| v.parse().ok());
        if cur.map_or(true, |c| at > c) {
            set_meta(conn, SETTINGS_SENT, Some(&at.to_string()))?;
        }
    }
    Ok(())
}

/// The newer value of a shared setting wins. Returns whether it was written.
fn apply_setting(tx: &Connection, row: &Row) -> AppResult<bool> {
    let (Some(k), Some(v), Some(at)) = (
        row.get("key").and_then(|v| v.as_str()),
        row.get("value").and_then(|v| v.as_str()),
        row.get("updated_at").and_then(|v| v.as_i64()),
    ) else {
        return Ok(false);
    };
    if !SHARED_SETTINGS.contains(&k) || serde_json::from_str::<Value>(v).is_err() {
        return Ok(false);
    }
    let n = tx.execute(
        "INSERT INTO user_settings (key, value, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
         WHERE excluded.updated_at > user_settings.updated_at",
        params![k, v, at],
    )?;
    Ok(n > 0)
}

// ─── Applying rows from other devices ────────────────────────────────────────

/// Applies rows that came from other devices, in one transaction.
pub fn apply(conn: &mut Connection, schema: &Schema, me: &str, incoming: Vec<(String, Row)>, now: i64) -> AppResult<Applied> {
    let mut by_table: HashMap<String, Vec<Row>> = HashMap::new();
    let mut settings: Vec<Row> = Vec::new();
    for (t, r) in incoming {
        if t == SETTING_TABLE {
            settings.push(r);
        } else {
            by_table.entry(t).or_default().push(r);
        }
    }
    let mut report = Applied::default();
    let tx = conn.transaction()?;
    tx.execute_batch("PRAGMA defer_foreign_keys = ON")?;
    set_remote_flag(&tx, true)?;
    let mut losers: Vec<(String, String, String)> = Vec::new();
    for t in &schema.tables {
        let Some(mut rows) = by_table.remove(&t.name) else { continue };
        // Every version of a row is applied in turn, oldest first: two devices'
        // concurrent versions of the same row both count.
        rows.sort_by(|a, b| {
            (a.get("id").and_then(|v| v.as_str()), key(a)).cmp(&(b.get("id").and_then(|v| v.as_str()), key(b)))
        });
        for row in rows {
            apply_one(&tx, schema, t, row, me, now, &mut report, &mut losers)?;
        }
    }
    for (table, from, to) in losers {
        report.merged += repoint_children(&tx, schema, &table, &from, &to, me, now)?;
    }
    settings.sort_by_key(|r| r.get("updated_at").and_then(|v| v.as_i64()));
    for r in &settings {
        if apply_setting(&tx, r)? {
            report.rows += 1;
            report.tables.insert("user_settings".into());
        }
    }
    set_remote_flag(&tx, false)?;
    tx.commit().map_err(|e| AppError::Other(format!("as alterações recebidas não puderam ser gravadas: {e}")))?;
    Ok(report)
}

#[allow(clippy::too_many_arguments)]
fn apply_one(
    tx: &Connection,
    schema: &Schema,
    t: &Table,
    mut row: Row,
    me: &str,
    now: i64,
    report: &mut Applied,
    losers: &mut Vec<(String, String, String)>,
) -> AppResult<()> {
    let clock = row.remove(CLOCK_KEY).as_ref().and_then(clock_from);
    row.retain(|c, _| t.columns.contains(c));
    let Some(id) = row.get("id").and_then(|v| v.as_str()).map(str::to_string) else { return Ok(()) };
    let Some(k) = key(&row) else { return Ok(()) };
    // References to rows that were joined into another.
    for (col, parent) in &t.refs {
        if let Some(Value::String(v)) = row.get(col) {
            if let Some(to) = merged_into(tx, parent, v)? {
                row.insert(col.clone(), Value::String(to));
            }
        }
    }
    let local = read_row(tx, t, &id)?;
    let Some(remote_clock) = clock else {
        return apply_legacy(tx, schema, t, row, &id, k, local, me, now, report, losers);
    };
    let Some(local) = local else {
        save_clock(tx, &t.name, &id, &remote_clock)?;
        return upsert(tx, schema, t, row, &id, me, now, report, losers);
    };
    let stored = load_clock(tx, &t.name, &id)?;
    let unsent = has_unsent(tx, &t.name, &id)?;
    let mut mine = stored.clone();
    if unsent {
        *mine.entry(me.to_string()).or_insert(0) += 1;
    }
    let joined = join(&stored, &remote_clock);
    match compare(&remote_clock, &mine) {
        // Written after seeing everything this device has: it replaces.
        Seen::Covers => {
            save_clock(tx, &t.name, &id, &joined)?;
            if same_content(&row, &local, t) && key(&local) >= Some(k) {
                return Ok(());
            }
            upsert(tx, schema, t, row, &id, me, now, report, losers)
        }
        // Older than what is here: nothing to do.
        Seen::Behind => save_clock(tx, &t.name, &id, &joined),
        // Neither saw the other: keep both.
        Seen::Concurrent => {
            let (merged, diffs) = merge_rows(&local, &row, t);
            remember_diffs(tx, &t.name, &id, &diffs, now)?;
            save_clock(tx, &t.name, &id, &joined)?;
            if same_content(&merged, &row, t) {
                // The arriving row already holds everything written here.
                mark_row_sent(tx, &t.name, &id, now)?;
                upsert(tx, schema, t, row, &id, me, now, report, losers)
            } else {
                write_merged(tx, t, &id, &merged, [&local, &row], me)?;
                report.rows += 1;
                report.tables.insert(t.name.clone());
                Ok(())
            }
        }
    }
}

/// A row from an older version of the app (no version vector): the 0.7 rules.
#[allow(clippy::too_many_arguments)]
fn apply_legacy(
    tx: &Connection,
    schema: &Schema,
    t: &Table,
    mut row: Row,
    id: &str,
    k: (i64, i64, String),
    local: Option<Row>,
    me: &str,
    now: i64,
    report: &mut Applied,
    losers: &mut Vec<(String, String, String)>,
) -> AppResult<()> {
    // Two edits of the same row that never saw each other (typically the
    // creator profile, filled on the phone and on the computer before the
    // first sync): the newer one wins, but a field it left empty keeps what
    // the other side wrote, so nothing already typed is lost.
    let concurrent = local.is_some() && has_unsent(tx, &t.name, id)?;
    if let Some(lk) = local.as_ref().and_then(key) {
        if lk >= k {
            if concurrent {
                let mut mine = local.clone().unwrap_or_default();
                let filled = fill_empty(&mut mine, &row);
                if !filled.is_empty() {
                    update_columns(tx, t, id, &mine, &filled)?;
                    report.rows += 1;
                    report.tables.insert(t.name.clone());
                }
            }
            return Ok(());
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
    upsert(tx, schema, t, row, id, me, now, report, losers)
}

/// Writes an arriving row. A live row of this device that collides with it on
/// a unique rule (the same tag name, the same network on a content) is joined
/// with it: the lower id stays on every device, with what both had.
#[allow(clippy::too_many_arguments)]
fn upsert(
    tx: &Connection,
    schema: &Schema,
    t: &Table,
    mut row: Row,
    id: &str,
    me: &str,
    now: i64,
    report: &mut Applied,
    losers: &mut Vec<(String, String, String)>,
) -> AppResult<()> {
    let _ = schema;
    let mut rewrite: Option<(Row, Row)> = None;
    for other in collisions(tx, t, &row, id)? {
        let other_row = read_row(tx, t, &other)?;
        if id < other.as_str() {
            // The arriving row is older: it stays, this device's row goes,
            // and what that row had is joined into the one that stays.
            if let Some(o) = other_row.as_ref() {
                let (merged, diffs) = merge_rows(&row, o, t);
                remember_diffs(tx, &t.name, id, &diffs, now)?;
                if !same_content(&merged, &row, t) {
                    rewrite = Some((merged, o.clone()));
                }
            }
            retire_local(tx, t, &other, me, now)?;
            remember_merge(tx, &t.name, &other, id, now)?;
            losers.push((t.name.clone(), other, id.to_string()));
        } else {
            // Kept as deleted, as the other device will do once it sees ours;
            // what it had is joined into this device's row.
            if let Some(o) = other_row.as_ref() {
                let (merged, diffs) = merge_rows(o, &row, t);
                remember_diffs(tx, &t.name, &other, &diffs, now)?;
                if !same_content(&merged, o, t) {
                    write_merged(tx, t, &other, &merged, [o, &row], me)?;
                }
            }
            row.insert("deleted_at".into(), row.get("updated_at").cloned().unwrap_or(Value::from(now)));
            remember_merge(tx, &t.name, id, &other, now)?;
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
    if let Some((merged, o)) = rewrite {
        write_merged(tx, t, id, &merged, [&row, &o], me)?;
    }
    report.rows += 1;
    report.tables.insert(t.name.clone());
    Ok(())
}

// ─── Differences between devices (0.16) ──────────────────────────────────────

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffView {
    pub id: i64,
    pub entity: String,
    pub entity_id: String,
    /// The row's title or name, to say what the difference is about.
    pub subject: String,
    pub field: String,
    pub kept: Value,
    pub other: Value,
    pub other_at: i64,
    /// The other device's name, when known.
    pub other_device: Option<String>,
}

fn subject_of(row: &Row) -> String {
    ["title", "name", "display_name", "main_niche", "video_name"]
        .iter()
        .find_map(|c| row.get(*c).and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()))
        .unwrap_or("")
        .chars()
        .take(80)
        .collect()
}

/// Differences still open: the row is live and still holds the kept value
/// (one changed since, by hand or by a newer sync, is closed on the way).
pub fn list_diffs(conn: &Connection, schema: &Schema, now: i64) -> AppResult<Vec<DiffView>> {
    let rows: Vec<(i64, String, String, String, String, String, i64, Option<String>, Option<String>)> = conn
        .prepare(
            "SELECT c.id, c.entity, c.entity_id, c.field, c.kept, c.other, c.other_at, c.other_device, d.name
               FROM sync_conflicts c LEFT JOIN sync_devices d ON d.id = c.other_device
              WHERE c.resolved_at IS NULL ORDER BY c.created_at DESC, c.id DESC LIMIT 500",
        )?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?)))?
        .collect::<Result<_, _>>()?;
    let mut out = Vec::new();
    for (id, entity, entity_id, field, kept, other, other_at, other_device, device_name) in rows {
        let parse = |s: &str| serde_json::from_str::<Value>(s).unwrap_or(Value::Null);
        let (kept, other) = (parse(&kept), parse(&other));
        let row = schema.table(&entity).map(|t| read_row(conn, t, &entity_id)).transpose()?.flatten();
        let live = row.as_ref().filter(|r| r.get("deleted_at").is_none_or(|v| v.is_null()));
        match live {
            Some(r) if r.get(&field) == Some(&kept) && kept != other => out.push(DiffView {
                id,
                entity,
                entity_id,
                subject: subject_of(r),
                field,
                kept,
                other,
                other_at,
                other_device: device_name.or(other_device),
            }),
            _ => {
                conn.execute("UPDATE sync_conflicts SET resolved_at = ?1 WHERE id = ?2", params![now, id])?;
            }
        }
    }
    Ok(out)
}

/// Puts the other device's value in the row, as an edit of this device (it
/// syncs like any other). The value it replaces becomes the difference, so the
/// person can change their mind.
pub fn use_diff(conn: &mut Connection, schema: &Schema, id: i64, me: &str, now: i64) -> AppResult<()> {
    let (entity, entity_id, field, kept, other): (String, String, String, String, String) = conn
        .query_row(
            "SELECT entity, entity_id, field, kept, other FROM sync_conflicts WHERE id = ?1 AND resolved_at IS NULL",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()?
        .ok_or_else(|| AppError::Invalid("essa diferença já foi resolvida".into()))?;
    let t = schema.table(&entity).ok_or_else(|| AppError::Invalid("tabela desconhecida".into()))?;
    if !t.columns.contains(&field) || BOOKKEEPING.contains(&field.as_str()) {
        return Err(AppError::Invalid("campo desconhecido".into()));
    }
    let value: Value = serde_json::from_str(&other).map_err(|e| AppError::Invalid(e.to_string()))?;
    let tx = conn.transaction()?;
    tx.execute(
        &format!(
            "UPDATE \"{}\" SET \"{field}\" = ?1, updated_at = MAX(updated_at + 1, ?2), version = version + 1, device_id = ?3 WHERE id = ?4",
            t.name
        ),
        params![to_sql(&value), now, me, entity_id],
    )?;
    tx.execute("UPDATE sync_conflicts SET resolved_at = ?1 WHERE id = ?2", params![now, id])?;
    tx.execute(
        "INSERT INTO sync_conflicts (entity, entity_id, field, kept, other, other_at, other_device, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?6)
         ON CONFLICT(entity, entity_id, field, other) DO UPDATE SET kept = excluded.kept, resolved_at = NULL, created_at = excluded.created_at",
        params![entity, entity_id, field, other, kept, now, me],
    )?;
    tx.commit()?;
    Ok(())
}

/// Keeps the value that is in the row and closes the difference.
pub fn dismiss_diff(conn: &Connection, id: i64, now: i64) -> AppResult<()> {
    conn.execute("UPDATE sync_conflicts SET resolved_at = ?1 WHERE id = ?2", params![now, id])?;
    Ok(())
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
        "DELETE FROM sync_metadata WHERE key LIKE 'sync.cursor.%' OR key IN ('sync.last_batch', 'sync.last_snapshot', 'sync.settings_sent')",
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
        mark_settings_sent(c, out.settings_upto).unwrap();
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
        // An edit made after seeing the other's simply replaces it.
        b.execute("UPDATE ideas SET title = 'No computador', updated_at = 300, version = 2, device_id = 'b' WHERE id = '01'", []).unwrap();
        let from_b = send(&mut b);
        assert_eq!(recv(&mut a, "a", from_b).rows, 1);
        let t: String = a.query_row("SELECT title FROM ideas WHERE id = '01'", [], |r| r.get(0)).unwrap();
        assert_eq!(t, "No computador");
        // And it goes back: nothing new arrives at b, and nothing is merged.
        a.execute("UPDATE ideas SET title = 'De novo no celular', updated_at = 400, version = 3, device_id = 'a' WHERE id = '01'", []).unwrap();
        let from_a = send(&mut a);
        assert_eq!(recv(&mut b, "b", from_a).rows, 1);
        let t: String = b.query_row("SELECT title FROM ideas WHERE id = '01'", [], |r| r.get(0)).unwrap();
        assert_eq!(t, "De novo no celular");
        let diffs: i64 = b.query_row("SELECT COUNT(*) FROM sync_conflicts", [], |r| r.get(0)).unwrap();
        assert_eq!(diffs, 0);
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

    /// Exchanges until neither device has anything new: (a → b, b → a) rounds.
    fn settle(a: &mut Connection, b: &mut Connection) -> usize {
        for round in 1..=8 {
            let from_a = send(a);
            let from_b = send(b);
            if from_a.is_empty() && from_b.is_empty() {
                return round;
            }
            recv(b, "b", from_a);
            recv(a, "a", from_b);
        }
        panic!("the devices never agreed");
    }

    fn one(c: &Connection, sql: &str) -> String {
        c.query_row(sql, [], |r| r.get::<_, String>(0)).unwrap()
    }

    fn shared_idea(a: &mut Connection, b: &mut Connection) {
        idea(a, "01", "Original", 100, "a");
        let first = send(a);
        recv(b, "b", first);
    }

    #[test]
    fn concurrent_titles_keep_the_newer_and_offer_the_other() {
        let (mut a, mut b) = (db("a"), db("b"));
        shared_idea(&mut a, &mut b);
        a.execute("UPDATE ideas SET title = 'Pão de queijo', updated_at = 200, version = 2, device_id = 'a' WHERE id = '01'", []).unwrap();
        b.execute("UPDATE ideas SET title = 'Pão de queijo de frigideira', updated_at = 300, version = 2, device_id = 'b' WHERE id = '01'", []).unwrap();
        settle(&mut a, &mut b);
        for c in [&a, &b] {
            assert_eq!(one(c, "SELECT title FROM ideas WHERE id = '01'"), "Pão de queijo de frigideira");
            assert_eq!(one(c, "SELECT other FROM sync_conflicts WHERE field = 'title'"), "\"Pão de queijo\"");
        }
    }

    #[test]
    fn concurrent_texts_keep_both_once() {
        let (mut a, mut b) = (db("a"), db("b"));
        shared_idea(&mut a, &mut b);
        a.execute("UPDATE ideas SET description = 'Gravar na cozinha #receita', updated_at = 200, version = 2, device_id = 'a' WHERE id = '01'", []).unwrap();
        b.execute("UPDATE ideas SET description = 'Usar luz natural #pao', updated_at = 210, version = 2, device_id = 'b' WHERE id = '01'", []).unwrap();
        settle(&mut a, &mut b);
        let want = format!("Usar luz natural #pao{TEXT_JOINT}Gravar na cozinha #receita");
        for c in [&a, &b] {
            assert_eq!(one(c, "SELECT description FROM ideas WHERE id = '01'"), want);
        }
        // Later edits on one side replace as usual; nothing is joined again.
        a.execute("UPDATE ideas SET description = 'Versão final', updated_at = 500, version = 9, device_id = 'a' WHERE id = '01'", []).unwrap();
        settle(&mut a, &mut b);
        assert_eq!(one(&b, "SELECT description FROM ideas WHERE id = '01'"), "Versão final");
    }

    #[test]
    fn devices_that_send_at_the_same_time_still_agree() {
        let (mut a, mut b) = (db("a"), db("b"));
        shared_idea(&mut a, &mut b);
        a.execute("UPDATE ideas SET notes = 'do celular', category = 'Receitas', updated_at = 200, version = 2, device_id = 'a' WHERE id = '01'", []).unwrap();
        b.execute("UPDATE ideas SET notes = 'do computador', updated_at = 200, version = 2, device_id = 'b' WHERE id = '01'", []).unwrap();
        // Both upload before either downloads (the race the old rules lost).
        let from_a = send(&mut a);
        let from_b = send(&mut b);
        recv(&mut a, "a", from_b);
        recv(&mut b, "b", from_a);
        settle(&mut a, &mut b);
        let notes = one(&a, "SELECT notes FROM ideas WHERE id = '01'");
        assert_eq!(notes, one(&b, "SELECT notes FROM ideas WHERE id = '01'"));
        assert!(notes.contains("do celular") && notes.contains("do computador"), "{notes}");
        assert_eq!(one(&b, "SELECT category FROM ideas WHERE id = '01'"), "Receitas");
    }

    #[test]
    fn lists_and_handles_are_joined() {
        let (mut a, mut b) = (db("a"), db("b"));
        for (c, d, at, platforms, handles) in [
            (&a, "a", 100, r#"["tiktok"]"#, r#"{"tiktok":"@cozinha"}"#),
            (&b, "b", 200, r#"["instagram","tiktok"]"#, r#"{"instagram":"@cozinha.ig","tiktok":"@cozinha_br"}"#),
        ] {
            c.execute(
                "INSERT INTO creator_profiles (id, platforms, handles, created_at, updated_at, device_id) VALUES ('creator-profile', ?1, ?2, ?3, ?3, ?4)",
                params![platforms, handles, at, d],
            )
            .unwrap();
        }
        settle(&mut a, &mut b);
        for c in [&a, &b] {
            assert_eq!(one(c, "SELECT platforms FROM creator_profiles"), r#"["instagram","tiktok"]"#);
            let h: Value = serde_json::from_str(&one(c, "SELECT handles FROM creator_profiles")).unwrap();
            assert_eq!(h["instagram"], "@cozinha.ig");
            assert_eq!(h["tiktok"], "@cozinha_br", "the newer @ stays");
            let other: String = one(c, "SELECT other FROM sync_conflicts WHERE field = 'handles'");
            assert!(other.contains("@cozinha\\\""), "the other @ waits in Diferenças: {other}");
        }
    }

    #[test]
    fn the_same_template_on_both_devices_ends_as_one_with_both_texts() {
        let (mut a, mut b) = (db("a"), db("b"));
        a.execute(
            "INSERT INTO content_templates (id, name, description, created_at, updated_at, device_id) VALUES ('t1', 'Receita', 'Mostrar o prato pronto', 100, 100, 'a')",
            [],
        )
        .unwrap();
        b.execute(
            "INSERT INTO content_templates (id, name, description, notes, created_at, updated_at, device_id) VALUES ('t2', 'receita', 'Lista de ingredientes', 'luz', 200, 200, 'b')",
            [],
        )
        .unwrap();
        settle(&mut a, &mut b);
        for c in [&a, &b] {
            let live: Vec<(String, String, String)> = c
                .prepare("SELECT id, description, notes FROM content_templates WHERE deleted_at IS NULL")
                .unwrap()
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
                .unwrap()
                .collect::<Result<_, _>>()
                .unwrap();
            assert_eq!(live.len(), 1);
            assert_eq!(live[0].0, "t1");
            assert!(live[0].1.contains("Mostrar o prato pronto") && live[0].1.contains("Lista de ingredientes"), "{:?}", live[0]);
            assert_eq!(live[0].2, "luz");
        }
    }

    #[test]
    fn shared_settings_travel_and_device_settings_stay() {
        let (mut a, mut b) = (db("a"), db("b"));
        a.execute_batch(
            r#"INSERT INTO user_settings (key, value, updated_at) VALUES
                 ('nav.hidden', '["carousel"]', 100),
                 ('appearance.theme', '"light"', 100);"#,
        )
        .unwrap();
        b.execute("INSERT INTO user_settings (key, value, updated_at) VALUES ('nav.hidden', '[]', 50)", []).unwrap();
        settle(&mut a, &mut b);
        assert_eq!(one(&b, "SELECT value FROM user_settings WHERE key = 'nav.hidden'"), r#"["carousel"]"#);
        let theme: i64 = b.query_row("SELECT COUNT(*) FROM user_settings WHERE key = 'appearance.theme'", [], |r| r.get(0)).unwrap();
        assert_eq!(theme, 0);
        // The newer change, made on the other device, comes back.
        b.execute("UPDATE user_settings SET value = '[]', updated_at = 300 WHERE key = 'nav.hidden'", []).unwrap();
        settle(&mut a, &mut b);
        assert_eq!(one(&a, "SELECT value FROM user_settings WHERE key = 'nav.hidden'"), "[]");
    }

    #[test]
    fn rows_from_an_older_app_still_apply() {
        let (mut a, mut b) = (db("a"), db("b"));
        idea(&a, "01", "Do app antigo", 100, "a");
        let mut rows = send(&mut a);
        for (_, r) in &mut rows {
            r.remove(CLOCK_KEY);
        }
        recv(&mut b, "b", rows);
        assert_eq!(one(&b, "SELECT title FROM ideas WHERE id = '01'"), "Do app antigo");
    }


    #[test]
    fn a_difference_can_be_used_and_swapped_back() {
        let (mut a, mut b) = (db("a"), db("b"));
        shared_idea(&mut a, &mut b);
        a.execute("UPDATE ideas SET title = 'Título A', updated_at = 200, version = 2, device_id = 'a' WHERE id = '01'", []).unwrap();
        b.execute("UPDATE ideas SET title = 'Título B', updated_at = 300, version = 2, device_id = 'b' WHERE id = '01'", []).unwrap();
        settle(&mut a, &mut b);
        let s = Schema::load(&a).unwrap();
        let open = list_diffs(&a, &s, 1).unwrap();
        assert_eq!(open.len(), 1);
        assert_eq!((open[0].subject.as_str(), open[0].other.as_str()), ("Título B", Some("Título A")));
        use_diff(&mut a, &s, open[0].id, "a", 1_000).unwrap();
        assert_eq!(one(&a, "SELECT title FROM ideas WHERE id = '01'"), "Título A");
        let back = list_diffs(&a, &s, 1_001).unwrap();
        assert_eq!(back.len(), 1);
        assert_eq!(back[0].other, Value::from("Título B"));
        // The choice travels; on b the old difference closes by itself.
        settle(&mut a, &mut b);
        assert_eq!(one(&b, "SELECT title FROM ideas WHERE id = '01'"), "Título A");
        let sb = Schema::load(&b).unwrap();
        assert!(list_diffs(&b, &sb, 2_000).unwrap().is_empty());
        dismiss_diff(&a, back[0].id, 2_000).unwrap();
        assert!(list_diffs(&a, &s, 2_001).unwrap().is_empty());
    }

}
