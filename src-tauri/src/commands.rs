use tauri::State;

use crate::{
    database::Database,
    error::{AppError, AppResult},
    models::{CheckpointResult, DeletePageResult, Page, PageContent, SaveReceipt, SeedResult},
};

pub struct AppState {
    database: Database,
}

impl AppState {
    pub fn new(database: Database) -> Self {
        Self { database }
    }
}

async fn execute_database<T, F>(database: Database, operation: F) -> AppResult<T>
where
    T: Send + 'static,
    F: FnOnce(Database) -> AppResult<T> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(move || operation(database))
        .await
        .map_err(|error| {
            AppError::internal(format!("The database worker stopped unexpectedly: {error}"))
        })?
}

#[tauri::command]
pub async fn list_pages(state: State<'_, AppState>) -> AppResult<Vec<Page>> {
    execute_database(state.database.clone(), |database| database.list_pages()).await
}

#[tauri::command]
pub async fn search_pages(
    state: State<'_, AppState>,
    query: String,
    limit: Option<u32>,
) -> AppResult<Vec<Page>> {
    execute_database(state.database.clone(), move |database| {
        database.search_pages(&query, limit)
    })
    .await
}

#[tauri::command]
pub async fn create_page(
    state: State<'_, AppState>,
    parent_id: Option<String>,
    title: Option<String>,
    position: Option<f64>,
) -> AppResult<Page> {
    execute_database(state.database.clone(), move |database| {
        database.create_page(parent_id, title, position)
    })
    .await
}

#[tauri::command]
pub async fn rename_page(
    state: State<'_, AppState>,
    page_id: String,
    title: String,
) -> AppResult<Page> {
    execute_database(state.database.clone(), move |database| {
        database.rename_page(&page_id, &title)
    })
    .await
}

#[tauri::command]
pub async fn update_page_icon(
    state: State<'_, AppState>,
    page_id: String,
    icon: Option<String>,
) -> AppResult<Page> {
    execute_database(state.database.clone(), move |database| {
        database.update_page_icon(&page_id, icon)
    })
    .await
}

#[tauri::command]
pub async fn delete_page(
    state: State<'_, AppState>,
    page_id: String,
) -> AppResult<DeletePageResult> {
    execute_database(state.database.clone(), move |database| {
        database.delete_page(&page_id)
    })
    .await
}

#[tauri::command]
pub async fn move_page(
    state: State<'_, AppState>,
    page_id: String,
    parent_id: Option<String>,
    position: Option<f64>,
) -> AppResult<Page> {
    execute_database(state.database.clone(), move |database| {
        database.move_page(&page_id, parent_id, position)
    })
    .await
}

#[tauri::command]
pub async fn load_page_content(
    state: State<'_, AppState>,
    page_id: String,
) -> AppResult<PageContent> {
    execute_database(state.database.clone(), move |database| {
        database.load_page_content(&page_id)
    })
    .await
}

#[tauri::command]
pub async fn save_text_content(
    state: State<'_, AppState>,
    page_id: String,
    doc_json: String,
) -> AppResult<SaveReceipt> {
    execute_database(state.database.clone(), move |database| {
        database.save_text_content(&page_id, &doc_json)
    })
    .await
}

#[tauri::command]
pub async fn save_drawing_content(
    state: State<'_, AppState>,
    page_id: String,
    drawing_json: String,
) -> AppResult<SaveReceipt> {
    execute_database(state.database.clone(), move |database| {
        database.save_drawing_content(&page_id, &drawing_json)
    })
    .await
}

#[tauri::command]
pub async fn save_page_content(
    state: State<'_, AppState>,
    page_id: String,
    doc_json: String,
    drawing_json: String,
) -> AppResult<SaveReceipt> {
    execute_database(state.database.clone(), move |database| {
        database.save_page_content(&page_id, &doc_json, &drawing_json)
    })
    .await
}

#[tauri::command]
pub async fn flush_pending_saves(state: State<'_, AppState>) -> AppResult<CheckpointResult> {
    execute_database(state.database.clone(), |database| database.flush()).await
}

#[tauri::command]
pub async fn seed_fixture_pages(
    state: State<'_, AppState>,
    count: u32,
    title_prefix: Option<String>,
    children_per_root: Option<u32>,
) -> AppResult<SeedResult> {
    execute_database(state.database.clone(), move |database| {
        database.seed_fixture_pages(count, title_prefix, children_per_root)
    })
    .await
}
