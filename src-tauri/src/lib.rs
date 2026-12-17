//! CreatorDoc desktop core.
//!
//! Module map (spec §19): `database` (connection, migrations, backups, SQL
//! bridge), `commands` (IPC surface). `security`, `integrations`, `sync`,
//! and `notifications` arrive with their phases — see docs/ROADMAP.md.

mod commands;
mod database;
mod error;

use std::sync::Arc;
use std::time::Duration;

use tauri::Manager;

use database::{Database, Paths};

const AUTO_BACKUP_CHECK: Duration = Duration::from_secs(60 * 60);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .max_file_size(2_000_000)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // Updates come signed from the public installers repository; the app
        // checks only when the user allows it (Settings → Sobre).
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let db = Arc::new(Database::open(Paths::new(data_dir)));
            app.manage(db.clone());

            // Automatic backups: once at startup, then hourly checks against the
            // user's interval. Runs off the UI thread.
            std::thread::spawn(move || loop {
                match db.auto_backup_if_due() {
                    Ok(Some(b)) => log::info!("automatic backup written: {}", b.file_name),
                    Ok(None) => {}
                    Err(e) => log::warn!("automatic backup skipped: {e}"),
                }
                std::thread::sleep(AUTO_BACKUP_CHECK);
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::system::app_status,
            commands::system::export_write_file,
            commands::system::file_info,
            commands::db::db_select,
            commands::db::db_batch,
            commands::backup::backup_create,
            commands::backup::backup_list,
            commands::backup::backup_verify,
            commands::backup::backup_restore,
        ])
        .run(tauri::generate_context!())
        .expect("error while running CreatorDoc");
}
