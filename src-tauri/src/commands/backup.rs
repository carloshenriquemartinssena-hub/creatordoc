use std::path::PathBuf;
use std::sync::Arc;

use tauri::State;

use crate::database::backup::{self, BackupInfo, BackupKind, RestoreReport, VerifyReport};
use crate::database::Database;
use crate::error::AppResult;

#[tauri::command]
pub fn backup_create(db: State<'_, Arc<Database>>) -> AppResult<BackupInfo> {
    let dir = db.paths.backups_dir.clone();
    db.with(|c| backup::create(c, &dir, BackupKind::Manual))
}

#[tauri::command]
pub fn backup_list(db: State<'_, Arc<Database>>) -> AppResult<Vec<BackupInfo>> {
    backup::list(&db.paths.backups_dir)
}

#[tauri::command]
pub fn backup_verify(path: String) -> AppResult<VerifyReport> {
    backup::verify(&PathBuf::from(path))
}

#[tauri::command]
pub fn backup_restore(db: State<'_, Arc<Database>>, path: String) -> AppResult<RestoreReport> {
    let report = db.restore(&PathBuf::from(path))?;
    log::info!("restore completed ({} migrations applied)", report.migrations_applied);
    Ok(report)
}
