use std::{
    path::Path,
    sync::{Arc, Mutex, MutexGuard},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use rusqlite::{params, Connection, OptionalExtension, Row, Transaction, TransactionBehavior};
use serde_json::Value;
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    models::{
        CheckpointResult, DeletePageResult, Page, PageContent, SaveLayer, SaveReceipt, SeedResult,
    },
};

const SCHEMA_VERSION: i64 = 2;
const MAX_TITLE_CHARS: usize = 256;
const MAX_ICON_CHARS: usize = 64;
const MAX_ID_CHARS: usize = 128;
const MAX_SEARCH_CHARS: usize = 256;
const MAX_JSON_BYTES: usize = 64 * 1024 * 1024;
const MAX_FIXTURE_PAGES: u32 = 100_000;
const MAX_SEARCH_RESULTS: u32 = 500;
const POSITION_STEP: f64 = 1_024.0;
const EMPTY_DOC_JSON: &str = r#"{"type":"doc","content":[{"type":"paragraph"}]}"#;
const EMPTY_DRAWING_JSON: &str = "{}";

const CREATE_SCHEMA_V1: &str = r#"
CREATE TABLE pages (
    id TEXT PRIMARY KEY NOT NULL,
    parent_id TEXT NULL REFERENCES pages(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    position REAL NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    CHECK (length(trim(title)) BETWEEN 1 AND 256)
);

CREATE INDEX idx_pages_parent_position
    ON pages(parent_id, position, created_at, id);
CREATE INDEX idx_pages_title_nocase
    ON pages(title COLLATE NOCASE);

CREATE TABLE page_content (
    page_id TEXT PRIMARY KEY NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
    doc_json TEXT NOT NULL,
    drawing_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

PRAGMA user_version = 1;
"#;

const MIGRATE_SCHEMA_V1_TO_V2: &str = r#"
ALTER TABLE pages ADD COLUMN icon TEXT NULL;
PRAGMA user_version = 2;
"#;

#[derive(Clone)]
pub struct Database {
    connection: Arc<Mutex<Connection>>,
}

impl Database {
    pub fn open(path: &Path) -> AppResult<Self> {
        let mut connection = Connection::open(path)?;
        configure_connection(&connection, true)?;
        migrate(&mut connection)?;
        Ok(Self {
            connection: Arc::new(Mutex::new(connection)),
        })
    }

    #[cfg(test)]
    fn in_memory() -> AppResult<Self> {
        let mut connection = Connection::open_in_memory()?;
        configure_connection(&connection, false)?;
        migrate(&mut connection)?;
        Ok(Self {
            connection: Arc::new(Mutex::new(connection)),
        })
    }

    pub fn list_pages(&self) -> AppResult<Vec<Page>> {
        let connection = self.lock()?;
        let mut statement = connection.prepare(
            "SELECT id, parent_id, title, icon, position, created_at, updated_at
             FROM pages
             ORDER BY parent_id IS NOT NULL, parent_id, position, created_at, id",
        )?;
        let pages = statement
            .query_map([], page_from_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(pages)
    }

    pub fn search_pages(&self, query: &str, limit: Option<u32>) -> AppResult<Vec<Page>> {
        validate_search_query(query)?;
        let limit = limit.unwrap_or(50);
        if limit == 0 || limit > MAX_SEARCH_RESULTS {
            return Err(AppError::validation(format!(
                "Search limit must be between 1 and {MAX_SEARCH_RESULTS}."
            )));
        }

        let pattern = escaped_like_pattern(query.trim());
        let connection = self.lock()?;
        let mut statement = connection.prepare(
            "SELECT id, parent_id, title, icon, position, created_at, updated_at
             FROM pages
             WHERE title LIKE ?1 ESCAPE '\\' COLLATE NOCASE
             ORDER BY title COLLATE NOCASE, updated_at DESC, id
             LIMIT ?2",
        )?;
        let pages = statement
            .query_map(params![pattern, limit], page_from_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(pages)
    }

    pub fn create_page(
        &self,
        parent_id: Option<String>,
        title: Option<String>,
        position: Option<f64>,
    ) -> AppResult<Page> {
        let title = validate_title(title.as_deref().unwrap_or("Untitled"))?;
        let parent_id = validate_optional_id(parent_id)?;
        validate_optional_position(position)?;

        let id = Uuid::new_v4().to_string();
        let mut connection = self.lock()?;
        let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let timestamp = now_millis()?;

        if let Some(parent_id) = parent_id.as_deref() {
            ensure_page_exists(&transaction, parent_id)?;
        }

        let position = match position {
            Some(position) => position,
            None => next_position(&transaction, parent_id.as_deref(), None)?,
        };

        transaction.execute(
            "INSERT INTO pages
                (id, parent_id, title, position, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
            params![id, parent_id, title, position, timestamp],
        )?;
        transaction.execute(
            "INSERT INTO page_content
                (page_id, doc_json, drawing_json, updated_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![id, EMPTY_DOC_JSON, EMPTY_DRAWING_JSON, timestamp],
        )?;

        rebalance_sibling_positions_if_needed(&transaction, parent_id.as_deref())?;
        let page = get_page(&transaction, &id)?;
        transaction.commit()?;
        Ok(page)
    }

    pub fn rename_page(&self, page_id: &str, title: &str) -> AppResult<Page> {
        validate_id(page_id)?;
        let title = validate_title(title)?;
        let mut connection = self.lock()?;
        let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let timestamp = next_page_timestamp(&transaction, page_id)?;
        let changed = transaction.execute(
            "UPDATE pages SET title = ?2, updated_at = ?3 WHERE id = ?1",
            params![page_id, title, timestamp],
        )?;
        if changed == 0 {
            return Err(page_not_found(page_id));
        }

        let page = get_page(&transaction, page_id)?;
        transaction.commit()?;
        Ok(page)
    }

    pub fn update_page_icon(&self, page_id: &str, icon: Option<String>) -> AppResult<Page> {
        validate_id(page_id)?;
        let icon = validate_optional_icon(icon)?;
        let mut connection = self.lock()?;
        let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let timestamp = next_page_timestamp(&transaction, page_id)?;
        transaction.execute(
            "UPDATE pages SET icon = ?2, updated_at = ?3 WHERE id = ?1",
            params![page_id, icon, timestamp],
        )?;

        let page = get_page(&transaction, page_id)?;
        transaction.commit()?;
        Ok(page)
    }

    pub fn delete_page(&self, page_id: &str) -> AppResult<DeletePageResult> {
        validate_id(page_id)?;
        let mut connection = self.lock()?;
        let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;

        let deleted_pages: i64 = transaction.query_row(
            "WITH RECURSIVE subtree(id) AS (
                 SELECT id FROM pages WHERE id = ?1
                 UNION
                 SELECT pages.id
                 FROM pages
                 JOIN subtree ON pages.parent_id = subtree.id
             )
             SELECT COUNT(*) FROM subtree",
            [page_id],
            |row| row.get(0),
        )?;
        if deleted_pages == 0 {
            return Err(page_not_found(page_id));
        }

        transaction.execute("DELETE FROM pages WHERE id = ?1", [page_id])?;
        transaction.commit()?;
        Ok(DeletePageResult {
            deleted_pages: deleted_pages as u64,
        })
    }

    pub fn move_page(
        &self,
        page_id: &str,
        parent_id: Option<String>,
        position: Option<f64>,
    ) -> AppResult<Page> {
        validate_id(page_id)?;
        let parent_id = validate_optional_id(parent_id)?;
        validate_optional_position(position)?;
        let mut connection = self.lock()?;
        let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;

        let previous_parent_id = get_page(&transaction, page_id)?.parent_id;
        if let Some(parent_id) = parent_id.as_deref() {
            ensure_page_exists(&transaction, parent_id)?;
            if parent_id == page_id || is_descendant(&transaction, page_id, parent_id)? {
                return Err(AppError::conflict(
                    "A page cannot be moved into itself or one of its descendants.",
                ));
            }
        }

        let position = match position {
            Some(position) => position,
            None => next_position(&transaction, parent_id.as_deref(), Some(page_id))?,
        };
        let timestamp = next_page_timestamp(&transaction, page_id)?;
        transaction.execute(
            "UPDATE pages
             SET parent_id = ?2, position = ?3, updated_at = ?4
             WHERE id = ?1",
            params![page_id, parent_id, position, timestamp],
        )?;

        if previous_parent_id.as_deref() != parent_id.as_deref() {
            rebalance_sibling_positions_if_needed(&transaction, previous_parent_id.as_deref())?;
        }
        rebalance_sibling_positions_if_needed(&transaction, parent_id.as_deref())?;
        let page = get_page(&transaction, page_id)?;
        transaction.commit()?;
        Ok(page)
    }

    pub fn load_page_content(&self, page_id: &str) -> AppResult<PageContent> {
        validate_id(page_id)?;
        let connection = self.lock()?;
        let page = get_page(&connection, page_id)?;
        let content = connection
            .query_row(
                "SELECT page_id, doc_json, drawing_json, updated_at
                 FROM page_content
                 WHERE page_id = ?1",
                [page_id],
                |row| {
                    Ok(PageContent {
                        page_id: row.get(0)?,
                        doc_json: row.get(1)?,
                        drawing_json: row.get(2)?,
                        updated_at: row.get(3)?,
                    })
                },
            )
            .optional()?;

        Ok(content.unwrap_or_else(|| PageContent {
            page_id: page.id,
            doc_json: EMPTY_DOC_JSON.to_owned(),
            drawing_json: EMPTY_DRAWING_JSON.to_owned(),
            updated_at: page.updated_at,
        }))
    }

    pub fn save_text_content(&self, page_id: &str, doc_json: &str) -> AppResult<SaveReceipt> {
        validate_id(page_id)?;
        validate_prosemirror_json(doc_json)?;
        self.save_layer(page_id, Some(doc_json), None, SaveLayer::Text)
    }

    pub fn save_drawing_content(
        &self,
        page_id: &str,
        drawing_json: &str,
    ) -> AppResult<SaveReceipt> {
        validate_id(page_id)?;
        validate_json_object("Drawing snapshot", drawing_json)?;
        self.save_layer(page_id, None, Some(drawing_json), SaveLayer::Drawing)
    }

    pub fn save_page_content(
        &self,
        page_id: &str,
        doc_json: &str,
        drawing_json: &str,
    ) -> AppResult<SaveReceipt> {
        validate_id(page_id)?;
        validate_prosemirror_json(doc_json)?;
        validate_json_object("Drawing snapshot", drawing_json)?;
        self.save_layer(page_id, Some(doc_json), Some(drawing_json), SaveLayer::Both)
    }

    pub fn flush(&self) -> AppResult<CheckpointResult> {
        let connection = self.lock()?;
        let (busy, wal_frames, checkpointed_frames): (i64, i64, i64) =
            connection.query_row("PRAGMA wal_checkpoint(FULL)", [], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?))
            })?;
        Ok(CheckpointResult {
            busy: busy != 0,
            wal_frames: u32::try_from(wal_frames.max(0)).unwrap_or(u32::MAX),
            checkpointed_frames: u32::try_from(checkpointed_frames.max(0)).unwrap_or(u32::MAX),
        })
    }

    pub fn seed_fixture_pages(
        &self,
        count: u32,
        title_prefix: Option<String>,
        children_per_root: Option<u32>,
    ) -> AppResult<SeedResult> {
        if count == 0 || count > MAX_FIXTURE_PAGES {
            return Err(AppError::validation(format!(
                "Fixture count must be between 1 and {MAX_FIXTURE_PAGES}."
            )));
        }
        let title_prefix =
            validate_fixture_prefix(title_prefix.as_deref().unwrap_or("Fixture page"))?;
        let children_per_root = children_per_root.unwrap_or(9);
        if children_per_root > 1_000 {
            return Err(AppError::validation(
                "childrenPerRoot cannot be greater than 1000.",
            ));
        }

        let group_size = children_per_root.saturating_add(1);
        let mut connection = self.lock()?;
        let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let timestamp = now_millis()?;
        let mut inserted = 0_u32;

        {
            let mut insert_page = transaction.prepare_cached(
                "INSERT OR IGNORE INTO pages
                    (id, parent_id, title, position, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
            )?;
            let mut insert_content = transaction.prepare_cached(
                "INSERT OR IGNORE INTO page_content
                    (page_id, doc_json, drawing_json, updated_at)
                 VALUES (?1, ?2, ?3, ?4)",
            )?;

            for index in 0..count {
                let id = fixture_id(index);
                let group_start = if group_size == 0 {
                    index
                } else {
                    index - (index % group_size)
                };
                let parent_id = if children_per_root > 0 && index != group_start {
                    Some(fixture_id(group_start))
                } else {
                    None
                };
                let position = if parent_id.is_some() {
                    f64::from(index - group_start - 1) * POSITION_STEP
                } else if group_size == 0 {
                    f64::from(index) * POSITION_STEP
                } else {
                    f64::from(index / group_size) * POSITION_STEP
                };
                let title = format!("{title_prefix} {}", index + 1);

                let changed =
                    insert_page.execute(params![id, parent_id, title, position, timestamp])?;
                if changed > 0 {
                    insert_content.execute(params![
                        id,
                        EMPTY_DOC_JSON,
                        EMPTY_DRAWING_JSON,
                        timestamp
                    ])?;
                    inserted += 1;
                }
            }
        }

        transaction.commit()?;
        Ok(SeedResult {
            requested: count,
            inserted,
        })
    }

    fn save_layer(
        &self,
        page_id: &str,
        doc_json: Option<&str>,
        drawing_json: Option<&str>,
        layer: SaveLayer,
    ) -> AppResult<SaveReceipt> {
        let mut connection = self.lock()?;
        let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        ensure_page_exists(&transaction, page_id)?;
        let timestamp = next_page_timestamp(&transaction, page_id)?;
        ensure_content_row(&transaction, page_id, timestamp)?;

        match (doc_json, drawing_json) {
            (Some(doc_json), Some(drawing_json)) => {
                transaction.execute(
                    "UPDATE page_content
                     SET doc_json = ?2, drawing_json = ?3, updated_at = ?4
                     WHERE page_id = ?1",
                    params![page_id, doc_json, drawing_json, timestamp],
                )?;
            }
            (Some(doc_json), None) => {
                transaction.execute(
                    "UPDATE page_content
                     SET doc_json = ?2, updated_at = ?3
                     WHERE page_id = ?1",
                    params![page_id, doc_json, timestamp],
                )?;
            }
            (None, Some(drawing_json)) => {
                transaction.execute(
                    "UPDATE page_content
                     SET drawing_json = ?2, updated_at = ?3
                     WHERE page_id = ?1",
                    params![page_id, drawing_json, timestamp],
                )?;
            }
            (None, None) => {
                return Err(AppError::internal(
                    "A save operation must include at least one content layer.",
                ));
            }
        }
        transaction.execute(
            "UPDATE pages SET updated_at = ?2 WHERE id = ?1",
            params![page_id, timestamp],
        )?;
        transaction.commit()?;

        Ok(SaveReceipt {
            page_id: page_id.to_owned(),
            layer,
            updated_at: timestamp,
        })
    }

    fn lock(&self) -> AppResult<MutexGuard<'_, Connection>> {
        self.connection
            .lock()
            .map_err(|_| AppError::internal("The database lock was poisoned."))
    }
}

fn configure_connection(connection: &Connection, require_wal: bool) -> AppResult<()> {
    connection.busy_timeout(Duration::from_secs(5))?;
    connection.pragma_update(None, "foreign_keys", true)?;
    connection.pragma_update(None, "synchronous", "NORMAL")?;
    connection.pragma_update(None, "temp_store", "MEMORY")?;
    connection.pragma_update(None, "journal_size_limit", 64 * 1024 * 1024_i64)?;

    let journal_mode: String =
        connection.query_row("PRAGMA journal_mode = WAL", [], |row| row.get(0))?;
    if require_wal && !journal_mode.eq_ignore_ascii_case("wal") {
        return Err(AppError::internal(format!(
            "SQLite refused WAL mode and returned journal mode '{journal_mode}'."
        )));
    }
    Ok(())
}

fn migrate(connection: &mut Connection) -> AppResult<()> {
    let version: i64 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
    match version {
        0 => {
            let transaction =
                connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
            transaction.execute_batch(CREATE_SCHEMA_V1)?;
            transaction.execute_batch(MIGRATE_SCHEMA_V1_TO_V2)?;
            transaction.commit()?;
        }
        1 => {
            let transaction =
                connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
            transaction.execute_batch(MIGRATE_SCHEMA_V1_TO_V2)?;
            transaction.commit()?;
        }
        SCHEMA_VERSION => {}
        newer if newer > SCHEMA_VERSION => {
            return Err(AppError::conflict(format!(
                "Database schema version {newer} is newer than this app supports ({SCHEMA_VERSION})."
            )));
        }
        unsupported => {
            return Err(AppError::internal(format!(
                "No migration path is available from schema version {unsupported}."
            )));
        }
    }
    Ok(())
}

fn page_from_row(row: &Row<'_>) -> rusqlite::Result<Page> {
    Ok(Page {
        id: row.get(0)?,
        parent_id: row.get(1)?,
        title: row.get(2)?,
        icon: row.get(3)?,
        position: row.get(4)?,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

fn get_page(connection: &Connection, page_id: &str) -> AppResult<Page> {
    connection
        .query_row(
            "SELECT id, parent_id, title, icon, position, created_at, updated_at
             FROM pages
             WHERE id = ?1",
            [page_id],
            page_from_row,
        )
        .optional()?
        .ok_or_else(|| page_not_found(page_id))
}

fn ensure_page_exists(connection: &Connection, page_id: &str) -> AppResult<()> {
    let exists: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM pages WHERE id = ?1)",
        [page_id],
        |row| row.get(0),
    )?;
    if exists {
        Ok(())
    } else {
        Err(page_not_found(page_id))
    }
}

fn ensure_content_row(
    transaction: &Transaction<'_>,
    page_id: &str,
    timestamp: i64,
) -> AppResult<()> {
    transaction.execute(
        "INSERT OR IGNORE INTO page_content
            (page_id, doc_json, drawing_json, updated_at)
         VALUES (?1, ?2, ?3, ?4)",
        params![page_id, EMPTY_DOC_JSON, EMPTY_DRAWING_JSON, timestamp],
    )?;
    Ok(())
}

fn next_position(
    connection: &Connection,
    parent_id: Option<&str>,
    excluded_page_id: Option<&str>,
) -> AppResult<f64> {
    let position = connection.query_row(
        "SELECT COALESCE(MAX(position) + ?3, 0.0)
         FROM pages
         WHERE parent_id IS ?1
           AND (?2 IS NULL OR id != ?2)",
        params![parent_id, excluded_page_id, POSITION_STEP],
        |row| row.get(0),
    )?;
    Ok(position)
}

fn rebalance_sibling_positions_if_needed(
    transaction: &Transaction<'_>,
    parent_id: Option<&str>,
) -> AppResult<()> {
    let siblings = {
        let mut statement = transaction.prepare(
            "SELECT id, position
             FROM pages
             WHERE parent_id IS ?1
             ORDER BY position, created_at, id",
        )?;
        let rows = statement.query_map([parent_id], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, f64>(1)?))
        })?;
        rows.collect::<Result<Vec<_>, _>>()?
    };

    let needs_rebalance = siblings.iter().any(|(_, position)| !position.is_finite())
        || siblings.windows(2).any(|pair| {
            let previous = pair[0].1;
            let next = pair[1].1;
            let midpoint = previous + (next - previous) / 2.0;
            previous >= next || midpoint <= previous || midpoint >= next
        });
    if !needs_rebalance {
        return Ok(());
    }

    let mut update = transaction.prepare_cached(
        "UPDATE pages
         SET position = ?2
         WHERE id = ?1",
    )?;
    for (index, (page_id, _)) in siblings.iter().enumerate() {
        update.execute(params![page_id, index as f64 * POSITION_STEP])?;
    }
    Ok(())
}

fn next_page_timestamp(connection: &Connection, page_id: &str) -> AppResult<i64> {
    let timestamps = connection
        .query_row(
            "SELECT pages.updated_at, page_content.updated_at
             FROM pages
             LEFT JOIN page_content ON page_content.page_id = pages.id
             WHERE pages.id = ?1",
            [page_id],
            |row| Ok((row.get::<_, i64>(0)?, row.get::<_, Option<i64>>(1)?)),
        )
        .optional()?
        .ok_or_else(|| page_not_found(page_id))?;
    let previous = timestamps
        .1
        .map_or(timestamps.0, |value| value.max(timestamps.0));
    Ok(now_millis()?.max(previous.saturating_add(1)))
}

fn is_descendant(
    connection: &Connection,
    page_id: &str,
    candidate_descendant_id: &str,
) -> AppResult<bool> {
    let result = connection.query_row(
        "WITH RECURSIVE descendants(id) AS (
             SELECT id FROM pages WHERE parent_id = ?1
             UNION
             SELECT pages.id
             FROM pages
             JOIN descendants ON pages.parent_id = descendants.id
         )
         SELECT EXISTS(
             SELECT 1 FROM descendants WHERE id = ?2
         )",
        params![page_id, candidate_descendant_id],
        |row| row.get(0),
    )?;
    Ok(result)
}

fn validate_id(page_id: &str) -> AppResult<()> {
    let characters = page_id.chars().count();
    if page_id.trim() != page_id
        || characters == 0
        || characters > MAX_ID_CHARS
        || page_id.chars().any(char::is_control)
    {
        return Err(AppError::validation(format!(
            "Page id must contain 1 to {MAX_ID_CHARS} non-control characters without surrounding whitespace."
        )));
    }
    Ok(())
}

fn validate_optional_id(page_id: Option<String>) -> AppResult<Option<String>> {
    if let Some(page_id) = page_id.as_deref() {
        validate_id(page_id)?;
    }
    Ok(page_id)
}

fn validate_title(title: &str) -> AppResult<String> {
    let title = title.trim();
    let characters = title.chars().count();
    if characters == 0 || characters > MAX_TITLE_CHARS || title.chars().any(char::is_control) {
        return Err(AppError::validation(format!(
            "Title must contain 1 to {MAX_TITLE_CHARS} non-control characters."
        )));
    }
    Ok(title.to_owned())
}

fn validate_optional_icon(icon: Option<String>) -> AppResult<Option<String>> {
    match icon {
        None => Ok(None),
        Some(icon) => {
            let trimmed = icon.trim();
            if trimmed.is_empty() {
                return Ok(None);
            }
            if !is_single_symbol_icon(trimmed) {
                return Err(AppError::validation(
                    "Page icon must be a single emoji or symbol (no multi-character text).",
                ));
            }
            Ok(Some(trimmed.to_owned()))
        }
    }
}

/// Aceita 1 símbolo/emoji (incluindo compostos curtos). Rejeita texto multi-caractere.
fn is_single_symbol_icon(value: &str) -> bool {
    let chars: Vec<char> = value.chars().collect();
    if chars.is_empty() || chars.len() > 8 || chars.iter().any(|c| c.is_control()) {
        return false;
    }
    if value.chars().any(char::is_whitespace) {
        return false;
    }
    // Texto ASCII multi-caractere ("note", "ab") não é ícone; "x" ou "★" ou "🧭" sim.
    if chars.len() > 1 && chars.iter().all(|c| c.is_ascii_alphanumeric()) {
        return false;
    }
    // Limite de segurança alinhado a MAX_ICON_CHARS (emoji ZWJ raramente passa de 8).
    chars.len() <= MAX_ICON_CHARS
}

fn validate_fixture_prefix(prefix: &str) -> AppResult<String> {
    let prefix = prefix.trim();
    let characters = prefix.chars().count();
    if characters == 0
        || characters > MAX_TITLE_CHARS.saturating_sub(8)
        || prefix.chars().any(char::is_control)
    {
        return Err(AppError::validation(
            "Fixture title prefix must contain 1 to 248 non-control characters.",
        ));
    }
    Ok(prefix.to_owned())
}

fn validate_optional_position(position: Option<f64>) -> AppResult<()> {
    if position.is_some_and(|value| !value.is_finite()) {
        return Err(AppError::validation("Page position must be finite."));
    }
    Ok(())
}

fn validate_search_query(query: &str) -> AppResult<()> {
    if query.chars().count() > MAX_SEARCH_CHARS || query.chars().any(char::is_control) {
        return Err(AppError::validation(format!(
            "Search query must contain at most {MAX_SEARCH_CHARS} non-control characters."
        )));
    }
    Ok(())
}

fn validate_prosemirror_json(json: &str) -> AppResult<()> {
    let parsed = validate_json_object("Text document", json)?;
    let object = parsed
        .as_object()
        .ok_or_else(|| AppError::internal("JSON object validation returned a non-object value."))?;
    if object.get("type").and_then(Value::as_str) != Some("doc") {
        return Err(AppError::validation("Text document must have type 'doc'."));
    }
    if object
        .get("content")
        .is_some_and(|content| !content.is_array())
    {
        return Err(AppError::validation(
            "Text document content must be an array when present.",
        ));
    }
    Ok(())
}

fn validate_json_object(label: &str, json: &str) -> AppResult<Value> {
    if json.len() > MAX_JSON_BYTES {
        return Err(AppError::validation(format!(
            "{label} exceeds the {} MiB limit.",
            MAX_JSON_BYTES / (1024 * 1024)
        )));
    }
    let parsed: Value = serde_json::from_str(json)
        .map_err(|error| AppError::validation(format!("{label} is not valid JSON: {error}")))?;
    if !parsed.is_object() {
        return Err(AppError::validation(format!(
            "{label} must be a JSON object."
        )));
    }
    Ok(parsed)
}

fn escaped_like_pattern(query: &str) -> String {
    let mut pattern = String::with_capacity(query.len() + 2);
    pattern.push('%');
    for character in query.chars() {
        if matches!(character, '%' | '_' | '\\') {
            pattern.push('\\');
        }
        pattern.push(character);
    }
    pattern.push('%');
    pattern
}

fn fixture_id(index: u32) -> String {
    format!("fixture-{index:06}")
}

fn now_millis() -> AppResult<i64> {
    let elapsed = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| {
            AppError::internal(format!("System clock is before Unix epoch: {error}"))
        })?;
    i64::try_from(elapsed.as_millis())
        .map_err(|_| AppError::internal("Current timestamp does not fit in SQLite INTEGER."))
}

fn page_not_found(page_id: &str) -> AppError {
    AppError::not_found(format!("Page '{page_id}' does not exist."))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::ErrorCode;

    fn database() -> Database {
        Database::in_memory().expect("in-memory database should initialize")
    }

    #[test]
    fn creates_pages_with_content_and_sibling_positions() {
        let database = database();
        let first = database
            .create_page(None, Some("First".into()), None)
            .expect("first page should be created");
        let second = database
            .create_page(None, Some("Second".into()), None)
            .expect("second page should be created");

        assert_eq!(first.position, 0.0);
        assert_eq!(first.icon, None);
        assert_eq!(second.position, POSITION_STEP);
        assert_eq!(
            database
                .load_page_content(&first.id)
                .expect("default content should exist")
                .doc_json,
            EMPTY_DOC_JSON
        );
    }

    #[test]
    fn updates_and_clears_page_icons() {
        let database = database();
        let page = database
            .create_page(None, Some("Page".into()), None)
            .expect("page should be created");

        let with_icon = database
            .update_page_icon(&page.id, Some("🧭".into()))
            .expect("icon should update");
        assert_eq!(with_icon.icon.as_deref(), Some("🧭"));
        assert!(with_icon.updated_at > page.updated_at);

        let without_icon = database
            .update_page_icon(&page.id, None)
            .expect("icon should clear");
        assert_eq!(without_icon.icon, None);
        assert!(without_icon.updated_at > with_icon.updated_at);

        let error = database
            .update_page_icon(&page.id, Some("x".repeat(MAX_ICON_CHARS + 1)))
            .expect_err("oversized icons must be rejected");
        assert_eq!(error.code, ErrorCode::Validation);
    }

    #[test]
    fn migrates_v1_pages_to_nullable_icons_without_data_loss() {
        let mut connection =
            Connection::open_in_memory().expect("legacy in-memory database should open");
        configure_connection(&connection, false).expect("legacy database should configure");
        connection
            .execute_batch(CREATE_SCHEMA_V1)
            .expect("v1 schema should initialize");
        connection
            .execute(
                "INSERT INTO pages
                    (id, parent_id, title, position, created_at, updated_at)
                 VALUES (?1, NULL, ?2, ?3, ?4, ?4)",
                params!["legacy-page", "Legacy", 0.0_f64, 42_i64],
            )
            .expect("legacy page should insert");

        migrate(&mut connection).expect("v1 schema should migrate");

        let version: i64 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .expect("schema version should be readable");
        let (title, icon): (String, Option<String>) = connection
            .query_row(
                "SELECT title, icon FROM pages WHERE id = ?1",
                ["legacy-page"],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .expect("legacy page should remain readable");

        assert_eq!(version, SCHEMA_VERSION);
        assert_eq!(title, "Legacy");
        assert_eq!(icon, None);
    }

    #[test]
    fn rejects_tree_cycles() {
        let database = database();
        let root = database
            .create_page(None, Some("Root".into()), None)
            .expect("root should be created");
        let child = database
            .create_page(Some(root.id.clone()), Some("Child".into()), None)
            .expect("child should be created");
        let grandchild = database
            .create_page(Some(child.id.clone()), Some("Grandchild".into()), None)
            .expect("grandchild should be created");

        let error = database
            .move_page(&root.id, Some(grandchild.id), None)
            .expect_err("moving into a descendant must fail");
        assert_eq!(error.code, ErrorCode::Conflict);
    }

    #[test]
    fn deletes_an_entire_subtree_and_its_content() {
        let database = database();
        let root = database
            .create_page(None, Some("Root".into()), None)
            .expect("root should be created");
        let child = database
            .create_page(Some(root.id.clone()), Some("Child".into()), None)
            .expect("child should be created");
        database
            .create_page(Some(child.id.clone()), Some("Grandchild".into()), None)
            .expect("grandchild should be created");

        let result = database
            .delete_page(&root.id)
            .expect("subtree should be deleted");

        assert_eq!(result.deleted_pages, 3);
        assert!(database.list_pages().expect("pages should list").is_empty());
        assert_eq!(
            database
                .load_page_content(&child.id)
                .expect_err("deleted content must not remain")
                .code,
            ErrorCode::NotFound
        );
    }

    #[test]
    fn saves_text_and_drawing_independently() {
        let database = database();
        let page = database
            .create_page(None, Some("Page".into()), None)
            .expect("page should be created");
        let doc_json = r#"{"type":"doc","content":[]}"#;
        let drawing_json = r#"{"store":{"shape:1":{"typeName":"shape"}}}"#;

        let text_receipt = database
            .save_text_content(&page.id, doc_json)
            .expect("text should save");
        let drawing_receipt = database
            .save_drawing_content(&page.id, drawing_json)
            .expect("drawing should save");
        let content = database
            .load_page_content(&page.id)
            .expect("content should load");

        assert_eq!(content.doc_json, doc_json);
        assert_eq!(content.drawing_json, drawing_json);
        assert!(drawing_receipt.updated_at > text_receipt.updated_at);
    }

    #[test]
    fn search_treats_like_metacharacters_literally() {
        let database = database();
        database
            .create_page(None, Some("100% literal".into()), None)
            .expect("page should be created");
        database
            .create_page(None, Some("100 percent".into()), None)
            .expect("page should be created");

        let results = database
            .search_pages("%", None)
            .expect("search should succeed");

        assert_eq!(results.len(), 1);
        assert_eq!(results[0].title, "100% literal");
    }

    #[test]
    fn fixture_seed_is_idempotent_and_hierarchical() {
        let database = database();
        let first = database
            .seed_fixture_pages(25, Some("Bench".into()), Some(4))
            .expect("fixtures should seed");
        let second = database
            .seed_fixture_pages(25, Some("Bench".into()), Some(4))
            .expect("fixtures should be idempotent");
        let pages = database.list_pages().expect("fixtures should list");

        assert_eq!(first.inserted, 25);
        assert_eq!(second.inserted, 0);
        assert_eq!(pages.len(), 25);
        assert_eq!(
            pages.iter().filter(|page| page.parent_id.is_none()).count(),
            5
        );
    }

    #[test]
    fn validates_content_before_writing() {
        let database = database();
        let page = database
            .create_page(None, Some("Page".into()), None)
            .expect("page should be created");

        let error = database
            .save_text_content(&page.id, "not-json")
            .expect_err("invalid JSON must be rejected");
        assert_eq!(error.code, ErrorCode::Validation);
        assert_eq!(
            database
                .load_page_content(&page.id)
                .expect("content should remain readable")
                .doc_json,
            EMPTY_DOC_JSON
        );
    }

    #[test]
    fn validates_prosemirror_document_shape_before_writing() {
        let database = database();
        let page = database
            .create_page(None, Some("Page".into()), None)
            .expect("page should be created");

        for invalid_document in [
            "{}",
            r#"{"type":"paragraph"}"#,
            r#"{"type":"doc","content":null}"#,
            r#"{"type":"doc","content":{}}"#,
        ] {
            let error = database
                .save_text_content(&page.id, invalid_document)
                .expect_err("semantically invalid documents must be rejected");
            assert_eq!(error.code, ErrorCode::Validation);
        }

        database
            .save_text_content(&page.id, r#"{"type":"doc"}"#)
            .expect("content may be omitted");
    }

    #[test]
    fn loads_default_content_without_repairing_a_missing_row() {
        let database = database();
        let page = database
            .create_page(None, Some("Page".into()), None)
            .expect("page should be created");
        {
            let connection = database.lock().expect("database should lock");
            connection
                .execute("DELETE FROM page_content WHERE page_id = ?1", [&page.id])
                .expect("content row should be removable");
        }

        let content = database
            .load_page_content(&page.id)
            .expect("missing content should use in-memory defaults");
        let remaining_rows: i64 = {
            let connection = database.lock().expect("database should lock");
            connection
                .query_row(
                    "SELECT COUNT(*) FROM page_content WHERE page_id = ?1",
                    [&page.id],
                    |row| row.get(0),
                )
                .expect("content count should be readable")
        };

        assert_eq!(content.doc_json, EMPTY_DOC_JSON);
        assert_eq!(content.drawing_json, EMPTY_DRAWING_JSON);
        assert_eq!(remaining_rows, 0);
    }

    #[test]
    fn keeps_updated_at_monotonic_when_the_wall_clock_moves_back() {
        let database = database();
        let page = database
            .create_page(None, Some("Page".into()), None)
            .expect("page should be created");
        let future_timestamp = now_millis()
            .expect("clock should be readable")
            .saturating_add(60_000);
        {
            let connection = database.lock().expect("database should lock");
            connection
                .execute(
                    "UPDATE pages SET updated_at = ?2 WHERE id = ?1",
                    params![page.id, future_timestamp],
                )
                .expect("page timestamp should update");
            connection
                .execute(
                    "UPDATE page_content SET updated_at = ?2 WHERE page_id = ?1",
                    params![page.id, future_timestamp],
                )
                .expect("content timestamp should update");
        }

        let receipt = database
            .save_text_content(&page.id, r#"{"type":"doc"}"#)
            .expect("text should save");
        let content = database
            .load_page_content(&page.id)
            .expect("content should load");

        assert_eq!(receipt.updated_at, future_timestamp + 1);
        assert_eq!(content.updated_at, receipt.updated_at);
    }

    #[test]
    fn rebalances_siblings_before_float_positions_collapse() {
        let database = database();
        let first_position = 1.0_f64;
        let adjacent_position = f64::from_bits(first_position.to_bits() + 1);
        let first = database
            .create_page(None, Some("First".into()), Some(first_position))
            .expect("first page should be created");
        let second = database
            .create_page(None, Some("Second".into()), Some(adjacent_position))
            .expect("second page should be created");
        let pages = database.list_pages().expect("pages should list");

        assert_eq!(
            pages
                .iter()
                .map(|page| page.id.as_str())
                .collect::<Vec<_>>(),
            vec![first.id.as_str(), second.id.as_str()]
        );
        assert_eq!(pages[0].position, 0.0);
        assert_eq!(pages[1].position, POSITION_STEP);
        assert_eq!(second.position, POSITION_STEP);
    }
}
