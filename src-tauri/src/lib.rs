mod commands;
mod database;
mod error;
mod models;

use std::fs;

use commands::AppState;
use database::Database;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            fs::create_dir_all(&app_data_dir)?;
            let database = Database::open(&app_data_dir.join("notizen.sqlite3"))?;
            app.manage(AppState::new(database));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_pages,
            commands::search_pages,
            commands::create_page,
            commands::rename_page,
            commands::update_page_icon,
            commands::delete_page,
            commands::move_page,
            commands::load_page_content,
            commands::save_text_content,
            commands::save_drawing_content,
            commands::save_page_content,
            commands::flush_pending_saves,
            commands::seed_fixture_pages,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Notizen");
}
