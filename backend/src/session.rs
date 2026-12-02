use axum::{
    async_trait,
    extract::FromRequestParts,
    http::{header::AUTHORIZATION, request::Parts},
};
use rand::RngCore;
use sha2::{Digest, Sha256};
use sqlx::PgPool;

use crate::{error::AppError, AppState};

// Tokens are 32 random bytes, so unguessable. We store SHA-256(token), never the token.
fn hash_token(token: &str) -> String {
    format!("{:x}", Sha256::digest(token.as_bytes()))
}

// Called after a code is verified. Returns the token the app must keep.
pub async fn create_session(
    db: &PgPool,
    user_id: &str,
    device: &str,
) -> Result<String, sqlx::Error> {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    let token: String = bytes.iter().map(|b| format!("{b:02x}")).collect();

    sqlx::query(
        "INSERT INTO sessions (user_id, token_hash, device, expires_at)
         VALUES ($1::uuid, $2, $3, now() + interval '30 days')",
    )
    .bind(user_id)
    .bind(hash_token(&token))
    .bind(device)
    .execute(db)
    .await?;

    Ok(token)
}

// "AuthUser" is an extractor: put it in a handler's arguments and Axum checks
// the "Authorization: Bearer <token>" header BEFORE your code runs.
// No valid session -> automatic 401 and your handler never executes.
pub struct AuthUser {
    pub user_id: String,
    pub session_id: String, // which device is making this request
}

#[async_trait]
impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let token = parts
            .headers
            .get(AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "))
            .ok_or(AppError::Unauthorized)?;

        // Valid = hash matches and not expired. Also records "last used".
        let row: Option<(String, String)> = sqlx::query_as(
            "UPDATE sessions SET last_used_at = now()
             WHERE token_hash = $1 AND expires_at > now()
             RETURNING user_id::text, id::text",
        )
        .bind(hash_token(token))
        .fetch_optional(&state.db)
        .await?;

        row.map(|(user_id, session_id)| AuthUser { user_id, session_id })
            .ok_or(AppError::Unauthorized)
    }
}

// Turns the browser's long User-Agent text into something readable, e.g. "Chrome on Android".
// Shown on the Devices screen so users can recognise their own devices.
pub fn describe_device(ua: &str) -> String {
    let browser = if ua.contains("Edg/") {
        "Edge"
    } else if ua.contains("OPR/") {
        "Opera"
    } else if ua.contains("Firefox/") {
        "Firefox"
    } else if ua.contains("Chrome/") {
        "Chrome"
    } else if ua.contains("Safari/") {
        "Safari"
    } else {
        "Browser"
    };
    // Android first: its User-Agent also contains the word "Linux".
    let os = if ua.contains("Android") {
        "Android"
    } else if ua.contains("iPhone") || ua.contains("iPad") {
        "iOS"
    } else if ua.contains("Windows") {
        "Windows"
    } else if ua.contains("Mac OS") {
        "macOS"
    } else if ua.contains("Linux") {
        "Linux"
    } else {
        "Unknown device"
    };
    format!("{browser} on {os}")
}

// For WebSockets: a browser can't put an Authorization header on a socket, so the app
// sends its token as the first message and we check it here (same rules as AuthUser).
pub async fn user_id_for_token(db: &PgPool, token: &str) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar(
        "UPDATE sessions SET last_used_at = now()
         WHERE token_hash = $1 AND expires_at > now()
         RETURNING user_id::text",
    )
    .bind(hash_token(token))
    .fetch_optional(db)
    .await
}
