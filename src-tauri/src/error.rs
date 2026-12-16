//! Error type shared by every command. Serialised as `{ code, message }` so the
//! frontend can branch on `code` and show `message` to the user.

use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("Banco de dados indisponível: {0}")]
    DatabaseUnavailable(String),
    #[error("Erro no banco de dados: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("Erro de arquivo: {0}")]
    Io(#[from] std::io::Error),
    #[error("Operação não permitida: {0}")]
    Forbidden(String),
    #[error("Dados inválidos: {0}")]
    Invalid(String),
    #[error("Backup inválido: {0}")]
    InvalidBackup(String),
    #[error("{0}")]
    Other(String),
}

impl AppError {
    fn code(&self) -> &'static str {
        match self {
            AppError::DatabaseUnavailable(_) => "database_unavailable",
            AppError::Sqlite(e) => match e.sqlite_error_code() {
                Some(rusqlite::ErrorCode::ConstraintViolation) => "constraint",
                Some(rusqlite::ErrorCode::DatabaseCorrupt) | Some(rusqlite::ErrorCode::NotADatabase) => {
                    "database_corrupt"
                }
                Some(rusqlite::ErrorCode::DatabaseBusy) | Some(rusqlite::ErrorCode::DatabaseLocked) => "busy",
                _ => "sqlite",
            },
            AppError::Io(_) => "io",
            AppError::Forbidden(_) => "forbidden",
            AppError::Invalid(_) => "invalid",
            AppError::InvalidBackup(_) => "invalid_backup",
            AppError::Other(_) => "other",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut s = serializer.serialize_struct("AppError", 2)?;
        s.serialize_field("code", self.code())?;
        s.serialize_field("message", &self.to_string())?;
        s.end()
    }
}

pub type AppResult<T> = Result<T, AppError>;
