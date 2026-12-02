use axum::{
    extract::{Path, State},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::{error::AppError, session::AuthUser, AppState};

// ---------- Privacy ----------

#[derive(Serialize, Deserialize)]
pub struct Privacy {
    find_me: String,
    message_me: String,
    see_posts: String,
    show_presence: String,
}

// The only values each setting accepts. Checked on the server, never trusted from the app.
const FIND_ME: &[&str] = &["everyone", "nobody"];
const MESSAGE_ME: &[&str] = &["everyone", "connections"];
const SEE_POSTS: &[&str] = &["everyone", "connections", "nobody"];
const SHOW_PRESENCE: &[&str] = &["everyone", "nobody"];

// GET /api/me/privacy
pub async fn get_privacy(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Privacy>, AppError> {
    let (find_me, message_me, see_posts, show_presence): (String, String, String, String) = sqlx::query_as(
        "SELECT find_me, message_me, see_posts, show_presence FROM users WHERE id = $1::uuid",
    )
    .bind(&user.user_id)
    .fetch_one(&state.db)
    .await?;
    Ok(Json(Privacy { find_me, message_me, see_posts, show_presence }))
}

// PUT /api/me/privacy
pub async fn update_privacy(
    State(state): State<AppState>,
    user: AuthUser,
    Json(body): Json<Privacy>,
) -> Result<Json<Privacy>, AppError> {
    if !FIND_ME.contains(&body.find_me.as_str())
        || !MESSAGE_ME.contains(&body.message_me.as_str())
        || !SEE_POSTS.contains(&body.see_posts.as_str())
        || !SHOW_PRESENCE.contains(&body.show_presence.as_str())
    {
        return Err(AppError::InvalidInput("Invalid privacy option."));
    }

    sqlx::query(
        "UPDATE users SET find_me = $2, message_me = $3, see_posts = $4, show_presence = $5 WHERE id = $1::uuid",
    )
    .bind(&user.user_id)
    .bind(&body.find_me)
    .bind(&body.message_me)
    .bind(&body.see_posts)
    .bind(&body.show_presence)
    .execute(&state.db)
    .await?;

    Ok(Json(body))
}

// ---------- Devices (sessions) ----------

#[derive(Serialize)]
pub struct SessionOut {
    id: String,
    device: String,
    created_at: String,
    last_used_at: String,
    current: bool, // true for the device making this request
}

// GET /api/me/sessions : every device currently logged in to this account.
pub async fn list_sessions(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Vec<SessionOut>>, AppError> {
    let rows: Vec<(String, String, String, String)> = sqlx::query_as(
        r#"SELECT id::text,
                  COALESCE(device, 'Unknown device'),
                  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
                  to_char(last_used_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
           FROM sessions
           WHERE user_id = $1::uuid AND expires_at > now()
           ORDER BY last_used_at DESC"#,
    )
    .bind(&user.user_id)
    .fetch_all(&state.db)
    .await?;

    let out = rows
        .into_iter()
        .map(|(id, device, created_at, last_used_at)| SessionOut {
            current: id == user.session_id,
            id,
            device,
            created_at,
            last_used_at,
        })
        .collect();
    Ok(Json(out))
}

// DELETE /api/me/sessions/:id : log ONE device out.
// "AND user_id = ..." means you can only remove your OWN sessions, never someone else's.
pub async fn revoke_session(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, AppError> {
    if !looks_like_uuid(&id) {
        return Err(AppError::InvalidInput("Invalid session id."));
    }
    sqlx::query("DELETE FROM sessions WHERE id = $1::uuid AND user_id = $2::uuid")
        .bind(&id)
        .bind(&user.user_id)
        .execute(&state.db)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

// POST /api/auth/logout : log THIS device out (deletes the session the token belongs to).
pub async fn logout(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Value>, AppError> {
    sqlx::query("DELETE FROM sessions WHERE id = $1::uuid")
        .bind(&user.session_id)
        .execute(&state.db)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

// POST /api/auth/logout-others : log out every device except this one.
pub async fn logout_others(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Value>, AppError> {
    sqlx::query("DELETE FROM sessions WHERE user_id = $1::uuid AND id <> $2::uuid")
        .bind(&user.user_id)
        .bind(&user.session_id)
        .execute(&state.db)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

pub fn looks_like_uuid(s: &str) -> bool {
    s.len() == 36 && s.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
}
