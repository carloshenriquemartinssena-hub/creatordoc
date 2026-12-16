//! Thin, guarded SQL bridge used by the frontend repositories.
//!
//! Domain queries live in TypeScript (one implementation shared by the desktop
//! app, the browser preview and the test suite — see docs/adr/0001). Rust owns
//! the connection, transactions, migrations and every native operation.
//! The webview only loads bundled local code (strict CSP), and statements that
//! could escape the database (ATTACH, PRAGMA, VACUUM…) are refused here.

use rusqlite::types::{Value, ValueRef};
use rusqlite::{params_from_iter, Connection};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Number, Value as Json};

use crate::error::{AppError, AppResult};

#[derive(Debug, Deserialize)]
pub struct Statement {
    pub sql: String,
    #[serde(default)]
    pub params: Vec<Json>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecResult {
    pub rows_affected: usize,
}

const FORBIDDEN: &[&str] = &["ATTACH", "DETACH", "PRAGMA", "VACUUM", "LOAD_EXTENSION", "APP_MIGRATIONS"];

fn guard(sql: &str) -> AppResult<()> {
    let upper = sql.to_ascii_uppercase();
    let words = upper.split(|c: char| !(c.is_ascii_alphanumeric() || c == '_'));
    for w in words {
        if FORBIDDEN.contains(&w) {
            return Err(AppError::Forbidden(format!("instrução não permitida pela ponte SQL: {w}")));
        }
    }
    Ok(())
}

fn to_sql(v: &Json) -> AppResult<Value> {
    Ok(match v {
        Json::Null => Value::Null,
        Json::Bool(b) => Value::Integer(i64::from(*b)),
        Json::Number(n) => match n.as_i64() {
            Some(i) => Value::Integer(i),
            None => Value::Real(n.as_f64().ok_or_else(|| AppError::Invalid("número fora do intervalo".into()))?),
        },
        Json::String(s) => Value::Text(s.clone()),
        Json::Array(_) | Json::Object(_) => Value::Text(v.to_string()),
    })
}

fn to_json(v: ValueRef<'_>) -> AppResult<Json> {
    Ok(match v {
        ValueRef::Null => Json::Null,
        ValueRef::Integer(i) => Json::Number(i.into()),
        ValueRef::Real(f) => Number::from_f64(f).map(Json::Number).unwrap_or(Json::Null),
        ValueRef::Text(t) => Json::String(String::from_utf8_lossy(t).into_owned()),
        ValueRef::Blob(_) => return Err(AppError::Invalid("colunas binárias não são expostas à interface".into())),
    })
}

fn bind(params: &[Json]) -> AppResult<Vec<Value>> {
    params.iter().map(to_sql).collect()
}

pub fn select(conn: &Connection, sql: &str, params: &[Json]) -> AppResult<Vec<Map<String, Json>>> {
    guard(sql)?;
    let mut stmt = conn.prepare(sql)?;
    if !stmt.readonly() {
        return Err(AppError::Forbidden("select só aceita consultas de leitura".into()));
    }
    let names: Vec<String> = stmt.column_names().into_iter().map(String::from).collect();
    let mut rows = stmt.query(params_from_iter(bind(params)?))?;
    let mut out = Vec::new();
    while let Some(row) = rows.next()? {
        let mut obj = Map::with_capacity(names.len());
        for (i, name) in names.iter().enumerate() {
            obj.insert(name.clone(), to_json(row.get_ref(i)?)?);
        }
        out.push(obj);
    }
    Ok(out)
}

/// Runs every statement in one transaction: all of them apply, or none does.
pub fn batch(conn: &mut Connection, statements: &[Statement]) -> AppResult<ExecResult> {
    for s in statements {
        guard(&s.sql)?;
    }
    let tx = conn.transaction()?;
    let mut rows_affected = 0;
    for s in statements {
        rows_affected += tx.execute(&s.sql, params_from_iter(bind(&s.params)?))?;
    }
    tx.commit()?;
    Ok(ExecResult { rows_affected })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn conn() -> Connection {
        let mut c = Connection::open_in_memory().unwrap();
        crate::database::register_functions(&c).unwrap();
        crate::database::migrations::apply_pending(&mut c).unwrap();
        c
    }

    fn st(sql: &str, params: Vec<Json>) -> Statement {
        Statement { sql: sql.into(), params }
    }

    #[test]
    fn refuses_escape_hatches() {
        let c = conn();
        for sql in ["ATTACH DATABASE 'x' AS y", "PRAGMA writable_schema = 1", "select * from app_migrations"] {
            assert!(matches!(select(&c, sql, &[]), Err(AppError::Forbidden(_))), "{sql}");
        }
        assert!(matches!(select(&c, "DELETE FROM ideas", &[]), Err(AppError::Forbidden(_))));
    }

    #[test]
    fn batch_is_atomic() {
        let mut c = conn();
        let ok = st("INSERT INTO ideas (id, title, created_at, updated_at) VALUES (?, ?, 1, 1)", vec![json!("a"), json!("A")]);
        let bad = st("INSERT INTO ideas (id, title, created_at, updated_at) VALUES (?, ?, 1, 1)", vec![json!("b"), json!("")]);
        assert!(batch(&mut c, &[ok, bad]).is_err());
        let rows = select(&c, "SELECT COUNT(*) AS n FROM ideas", &[]).unwrap();
        assert_eq!(rows[0]["n"], json!(0), "first insert rolled back with the failing one");
    }

    #[test]
    fn round_trips_values() {
        let mut c = conn();
        batch(
            &mut c,
            &[st(
                "INSERT INTO ideas (id, title, is_favorite, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
                vec![json!("a"), json!("Título ✓"), json!(true), json!(1_765_000_000_000_i64), json!(1)],
            )],
        )
        .unwrap();
        let rows = select(&c, "SELECT title, is_favorite, created_at, deleted_at FROM ideas", &[]).unwrap();
        assert_eq!(rows[0]["title"], json!("Título ✓"));
        assert_eq!(rows[0]["is_favorite"], json!(1));
        assert_eq!(rows[0]["created_at"], json!(1_765_000_000_000_i64));
        assert_eq!(rows[0]["deleted_at"], Json::Null);
    }
}
