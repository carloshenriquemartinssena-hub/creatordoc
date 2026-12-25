//! IMUNIXX desktop core.
//!
//! Module map (spec §19): `database` (connection, migrations, backups, SQL
//! bridge), `commands` (IPC surface), `sync` (devices through the user's
//! Google Drive). `security` and `integrations` arrive with their phases —
//! see docs/ROADMAP.md.

mod ai;
mod commands;
mod database;
mod distribution;
mod error;
mod legacy;
mod license;
mod media;
mod net;
mod sync;
mod tiktok;

use std::sync::Arc;
use std::time::Duration;

use tauri::Manager;

use database::{Database, Paths};

const AUTO_BACKUP_CHECK: Duration = Duration::from_secs(60 * 60);

/// Release builds abort on panic and have no console, so without this a crash
/// leaves no trace. The message goes to the log file the user can send us.
fn log_panics() {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        log::error!("crash: {info}");
        log::logger().flush();
        previous(info);
    }));
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // Updates come signed from the public installers repository; the app
    // checks only when the user allows it (Settings → Sobre). Desktop only:
    // Android gets new versions as APKs from GitHub.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    // Google sign-in for sync on Android (Google Identity Services).
    #[cfg(mobile)]
    let builder = builder.plugin(sync::android::plugin());
    // The person's files on the phone: picker, gallery, sharing (src/media).
    #[cfg(mobile)]
    let builder = builder.plugin(media::android::plugin());
    #[cfg(mobile)]
    let builder = builder.plugin(ai::vault::plugin());
    builder
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .max_file_size(2_000_000)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            log_panics();
            let (data_dir, distribution) = distribution::detect(app.path().app_data_dir()?);
            log::info!(
                "IMUNIXX {} starting ({} install)",
                app.package_info().version,
                distribution.as_str()
            );
            app.manage(distribution);
            app.manage(Arc::new(commands::ai::AiState::new()));
            app.manage(Arc::new(commands::license::LicenseState::new(data_dir.join("license"), distribution)));
            app.manage(Arc::new(sync::service::SyncState::default()));
            app.manage(Arc::new(tiktok::service::TikTokState::default()));

            // Data of the same installation under its old name (ADR 0008).
            let mut imported = false;
            if distribution == distribution::Distribution::Direct {
                if let Some(parent) = data_dir.parent() {
                    match legacy::import(&data_dir, &parent.join(legacy::LEGACY_IDENTIFIER)) {
                        Ok(true) => {
                            log::info!("data of the CreatorDoc installation imported");
                            imported = true;
                        }
                        Ok(false) => {}
                        Err(e) => log::error!("could not import the CreatorDoc data: {e}"),
                    }
                }
            }
            app.manage(legacy::Imported(imported));
            let db = Arc::new(Database::open(Paths::new(data_dir)));
            app.manage(db.clone());
            sync::service::start(app.handle().clone());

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
            commands::system::open_link,
            commands::donation::donation_pix,
            commands::community::community_feed,
            commands::community::community_apply_available,
            commands::community::community_apply,
            commands::system::export_write_file,
            commands::system::export_to_downloads,
            commands::system::export_images,
            commands::system::read_image_data_url,
            commands::system::file_info,
            commands::system::media_pick,
            commands::system::media_open,
            commands::system::media_share,
            commands::db::db_select,
            commands::db::db_batch,
            commands::backup::backup_create,
            commands::backup::backup_list,
            commands::backup::backup_verify,
            commands::backup::backup_restore,
            commands::ai::ai_status,
            commands::ai::ai_save_key,
            commands::ai::ai_remove_key,
            commands::ai::ai_connect_openrouter,
            commands::ai::ai_cancel_connect,
            commands::ai::ai_ollama_status,
            commands::ai::ai_models,
            commands::ai::ai_complete,
            commands::ai::ai_chat_stream,
            commands::ai::ai_chat_stop,
            commands::license::license_status,
            commands::license::license_activate,
            commands::license::license_open_store,
            commands::updates::update_latest,
            commands::updates::update_install_apk,
            commands::sync::sync_status,
            commands::sync::sync_connect,
            commands::sync::sync_cancel_connect,
            commands::sync::sync_disconnect,
            commands::sync::sync_now,
            commands::sync::sync_kick,
            commands::sync::sync_differences,
            commands::sync::sync_difference_use,
            commands::sync::sync_difference_dismiss,
            commands::sync::sync_files_set,
            commands::sync::file_resolve,
            commands::tiktok::tiktok_status,
            commands::tiktok::tiktok_connect,
            commands::tiktok::tiktok_cancel_connect,
            commands::tiktok::tiktok_disconnect,
            commands::tiktok::tiktok_upload,
        ])
        .run(tauri::generate_context!())
        .expect("error while running IMUNIXX");
}
