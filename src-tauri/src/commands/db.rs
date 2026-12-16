use std::sync::Arc;

use serde_json::{Map, Value};
use tauri::State;

use crate::database::sql_bridge::{self, ExecResult, Statement};
use crate::database::Database;
use crate::error::AppResult;

#[tauri::command]
pub fn db_select(db: State<'_, Arc<Database>>, sql: String, params: Vec<Value>) -> AppResult<Vec<Map<String, Value>>> {
    db.with(|c| sql_bridge::select(c, &sql, &params))
}

#[tauri::command]
pub fn db_batch(db: State<'_, Arc<Database>>, statements: Vec<Statement>) -> AppResult<ExecResult> {
    db.with(|c| sql_bridge::batch(c, &statements))
}
