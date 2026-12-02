use axum::{
    extract::{Path, State},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{
    error::AppError, profile::avatar_url, session::AuthUser, settings::looks_like_uuid, AppState,
};

fn target_id(raw: &str, me: &str) -> Result<String, AppError> {
    if !looks_like_uuid(raw) {
        return Err(AppError::NotFound("User not found."));
    }
    let id = raw.to_lowercase();
    if id == me {
        return Err(AppError::InvalidInput("You can't do that to yourself."));
    }
    Ok(id)
}

async fn user_exists(state: &AppState, id: &str) -> Result<(), AppError> {
    let found: Option<i32> = sqlx::query_scalar("SELECT 1 FROM users WHERE id = $1::uuid")
        .bind(id)
        .fetch_optional(&state.db)
        .await?;
    found.map(|_| ()).ok_or(AppError::NotFound("User not found."))
}

// ---------- POST /api/users/:id/block ----------
// Blocking also ends any connection or request between us and removes follows both ways,
// so nothing is left over if you ever unblock.
pub async fn block_user(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, AppError> {
    let target = target_id(&id, &user.user_id)?;
    user_exists(&state, &target).await?;

    let mut tx = state.db.begin().await?;
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING",
    )
    .bind(&user.user_id)
    .bind(&target)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "DELETE FROM connections
         WHERE LEAST(requester_id, addressee_id) = LEAST($1::uuid, $2::uuid)
           AND GREATEST(requester_id, addressee_id) = GREATEST($1::uuid, $2::uuid)",
    )
    .bind(&user.user_id)
    .bind(&target)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "DELETE FROM follows
         WHERE (follower_id = $1::uuid AND followee_id = $2::uuid)
            OR (follower_id = $2::uuid AND followee_id = $1::uuid)",
    )
    .bind(&user.user_id)
    .bind(&target)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;

    // Refresh the request counters of both people.
    let ping = r#"{"type":"request"}"#;
    state.hub.send_to(&user.user_id, ping);
    state.hub.send_to(&target, ping);
    Ok(Json(json!({ "blocked": true })))
}

// ---------- DELETE /api/users/:id/block ----------
// Unblocking does NOT bring the old connection back; they have to connect again.
pub async fn unblock_user(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, AppError> {
    let target = target_id(&id, &user.user_id)?;
    sqlx::query("DELETE FROM blocks WHERE blocker_id = $1::uuid AND blocked_id = $2::uuid")
        .bind(&user.user_id)
        .bind(&target)
        .execute(&state.db)
        .await?;
    Ok(Json(json!({ "blocked": false })))
}

// ---------- GET /api/blocks : the "Blocked contacts" screen ----------
pub async fn list_blocks(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Vec<Value>>, AppError> {
    let rows: Vec<(String, Option<String>, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT u.id::text, u.display_name, u.username, u.avatar_file
         FROM blocks b JOIN users u ON u.id = b.blocked_id
         WHERE b.blocker_id = $1::uuid
         ORDER BY b.created_at DESC",
    )
    .bind(&user.user_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(
        rows.into_iter()
            .map(|(id, name, username, avatar)| {
                json!({ "id": id, "display_name": name, "username": username, "avatar_url": avatar_url(avatar) })
            })
            .collect(),
    ))
}

// ---------- POST /api/reports ----------

const REASONS: &[&str] = &["spam", "harassment", "fake_account", "inappropriate", "other"];

#[derive(Deserialize)]
pub struct ReportBody {
    user_id: String,
    reason: String,
    details: Option<String>,
    message_id: Option<i64>, // optional: the exact message being reported
}

pub async fn report(
    State(state): State<AppState>,
    user: AuthUser,
    Json(b): Json<ReportBody>,
) -> Result<Json<Value>, AppError> {
    let target = target_id(&b.user_id, &user.user_id)?;
    if !REASONS.contains(&b.reason.as_str()) {
        return Err(AppError::InvalidInput("Please pick a reason."));
    }
    let details = b.details.as_deref().map(str::trim).filter(|d| !d.is_empty()).map(str::to_string);
    if details.as_ref().is_some_and(|d| d.chars().count() > 500) {
        return Err(AppError::InvalidInput("Details can be at most 500 characters."));
    }
    user_exists(&state, &target).await?;

    // At most 10 reports an hour (stops people from abusing the report button).
    let recent: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM reports WHERE reporter_id = $1::uuid AND created_at > now() - interval '1 hour'",
    )
    .bind(&user.user_id)
    .fetch_one(&state.db)
    .await?;
    if recent >= 10 {
        return Err(AppError::RateLimited("You've sent a lot of reports. Please try again later."));
    }

    // A reported message must be one that person wrote, in a chat I belong to.
    let conversation: Option<String> = match b.message_id {
        Some(mid) => {
            let found: Option<String> = sqlx::query_scalar(
                "SELECT m.conversation_id::text FROM messages m
                 JOIN conversation_members cm
                   ON cm.conversation_id = m.conversation_id AND cm.user_id = $2::uuid
                 WHERE m.id = $1 AND m.sender_id = $3::uuid",
            )
            .bind(mid)
            .bind(&user.user_id)
            .bind(&target)
            .fetch_optional(&state.db)
            .await?;
            if found.is_none() {
                return Err(AppError::InvalidInput("That message can't be reported."));
            }
            found
        }
        None => None,
    };

    sqlx::query(
        "INSERT INTO reports (reporter_id, reported_id, conversation_id, message_id, reason, details)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6)",
    )
    .bind(&user.user_id)
    .bind(&target)
    .bind(&conversation)
    .bind(b.message_id)
    .bind(&b.reason)
    .bind(&details)
    .execute(&state.db)
    .await?;
    Ok(Json(json!({ "ok": true })))
}
