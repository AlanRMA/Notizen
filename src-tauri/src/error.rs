use std::fmt;

use rusqlite::{Error as SqliteError, ErrorCode as SqliteErrorCode};
use serde::Serialize;

pub type AppResult<T> = Result<T, AppError>;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ErrorCode {
    Validation,
    NotFound,
    Conflict,
    DatabaseBusy,
    Database,
    Internal,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppError {
    pub code: ErrorCode,
    pub message: String,
}

impl AppError {
    pub fn validation(message: impl Into<String>) -> Self {
        Self::new(ErrorCode::Validation, message)
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new(ErrorCode::NotFound, message)
    }

    pub fn conflict(message: impl Into<String>) -> Self {
        Self::new(ErrorCode::Conflict, message)
    }

    pub fn internal(message: impl Into<String>) -> Self {
        Self::new(ErrorCode::Internal, message)
    }

    fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

impl fmt::Display for AppError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}: {}", self.code, self.message)
    }
}

impl fmt::Display for ErrorCode {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let value = match self {
            Self::Validation => "validation",
            Self::NotFound => "not_found",
            Self::Conflict => "conflict",
            Self::DatabaseBusy => "database_busy",
            Self::Database => "database",
            Self::Internal => "internal",
        };
        formatter.write_str(value)
    }
}

impl std::error::Error for AppError {}

impl From<SqliteError> for AppError {
    fn from(error: SqliteError) -> Self {
        if let SqliteError::SqliteFailure(details, _) = &error {
            if matches!(
                details.code,
                SqliteErrorCode::DatabaseBusy | SqliteErrorCode::DatabaseLocked
            ) {
                return Self::new(
                    ErrorCode::DatabaseBusy,
                    "The local database is temporarily busy. Please retry.",
                );
            }
        }

        Self::new(
            ErrorCode::Database,
            format!("The local database operation failed: {error}"),
        )
    }
}
