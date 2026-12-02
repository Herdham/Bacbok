use axum::{
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use serde_json::json;

// Every way a request can fail. Handlers return Result<_, AppError>,
// and Axum turns the error into a JSON response automatically.
pub enum AppError {
    InvalidInput(&'static str),
    RateLimited(&'static str),
    InvalidCode,
    TooManyAttempts,
    Unauthorized,
    Conflict(&'static str),
    Forbidden(&'static str),
    NotFound(&'static str),
    Internal,
}

// Lets us write `?` after a database call: any DB error becomes AppError::Internal.
// The real error is logged for us but never shown to the user.
impl From<sqlx::Error> for AppError {
    fn from(e: sqlx::Error) -> Self {
        tracing::error!("database error: {e}");
        AppError::Internal
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, code, message) = match self {
            AppError::InvalidInput(m) => (StatusCode::BAD_REQUEST, "invalid_input", m),
            AppError::RateLimited(m) => (StatusCode::TOO_MANY_REQUESTS, "rate_limited", m),
            AppError::InvalidCode => (
                StatusCode::UNAUTHORIZED,
                "invalid_code",
                "That code is incorrect or has expired.",
            ),
            AppError::TooManyAttempts => (
                StatusCode::TOO_MANY_REQUESTS,
                "too_many_attempts",
                "Too many wrong attempts. Please request a new code.",
            ),
            AppError::Unauthorized => (
                StatusCode::UNAUTHORIZED,
                "unauthorized",
                "Please log in again.",
            ),
            AppError::Conflict(m) => (StatusCode::CONFLICT, "conflict", m),
            AppError::Forbidden(m) => (StatusCode::FORBIDDEN, "forbidden", m),
            AppError::NotFound(m) => (StatusCode::NOT_FOUND, "not_found", m),
            AppError::Internal => (
                StatusCode::INTERNAL_SERVER_ERROR,
                "internal",
                "Something went wrong. Please try again.",
            ),
        };
        (status, Json(json!({ "error": code, "message": message }))).into_response()
    }
}
