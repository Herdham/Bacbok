use axum::{
    extract::{Path, State},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::PgPool;

use crate::{
    discover::my_account, error::AppError, session::AuthUser, settings::looks_like_uuid, AppState,
};

// ---------- GET /api/connections : the three lists on the Requests screen ----------

#[derive(Serialize)]
pub struct Entry {
    connection_id: String,
    user_id: String,
    display_name: Option<String>,
    username: Option<String>,
    avatar_url: Option<String>,
    kind: String,
}

type EntryRow = (String, String, Option<String>, Option<String>, Option<String>, String);

// "condition" is always one of our own fixed strings below, never user input.
async fn list_by(db: &PgPool, me: &str, condition: &str) -> Result<Vec<Entry>, sqlx::Error> {
    let sql = format!(
        "SELECT c.id::text, u.id::text, u.display_name, u.username, u.avatar_file, u.kind
         FROM connections c
         JOIN users u ON u.id = CASE WHEN c.requester_id = $1::uuid
                                     THEN c.addressee_id ELSE c.requester_id END
         WHERE {condition}
         ORDER BY c.created_at DESC"
    );
    let rows: Vec<EntryRow> = sqlx::query_as(&sql).bind(me).fetch_all(db).await?;
    Ok(rows
        .into_iter()
        .map(|(connection_id, user_id, display_name, username, avatar_file, kind)| Entry {
            connection_id,
            user_id,
            display_name,
            username,
            avatar_url: crate::profile::avatar_url(avatar_file),
            kind,
        })
        .collect())
}

pub async fn list(State(state): State<AppState>, user: AuthUser) -> Result<Json<Value>, AppError> {
    let me = &user.user_id;
    let incoming = list_by(&state.db, me, "c.status = 'pending' AND c.addressee_id = $1::uuid").await?;
    let outgoing = list_by(&state.db, me, "c.status = 'pending' AND c.requester_id = $1::uuid").await?;
    let connected = list_by(
        &state.db,
        me,
        "c.status = 'accepted' AND (c.requester_id = $1::uuid OR c.addressee_id = $1::uuid)",
    )
    .await?;
    Ok(Json(json!({ "incoming": incoming, "outgoing": outgoing, "connected": connected })))
}

// ---------- POST /api/connection-requests : "ask to connect" ----------

#[derive(Deserialize)]
pub struct RequestBody {
    user_id: String,
}

pub async fn send_request(
    State(state): State<AppState>,
    user: AuthUser,
    Json(body): Json<RequestBody>,
) -> Result<Json<Value>, AppError> {
    if !looks_like_uuid(&body.user_id) {
        return Err(AppError::InvalidInput("Invalid user."));
    }
    if body.user_id == user.user_id {
        return Err(AppError::InvalidInput("You can't connect with yourself."));
    }
    let (_, profile_done) = my_account(&state.db, &user.user_id).await?;
    if !profile_done {
        return Err(AppError::InvalidInput("Finish setting up your profile first."));
    }

    // The target must exist AND be discoverable. Same answer for both cases, so this
    // can't be used to find out whether a hidden account exists.
    let exists: Option<i32> = sqlx::query_scalar(
        "SELECT 1 FROM users
         WHERE id = $1::uuid AND find_me = 'everyone' AND display_name IS NOT NULL",
    )
    .bind(&body.user_id)
    .fetch_optional(&state.db)
    .await?;
    if exists.is_none() {
        return Err(AppError::NotFound("User not found."));
    }

    // Is there already a row between the two of us (in either direction)?
    let existing: Option<(String, String, String)> = sqlx::query_as(
        "SELECT id::text, requester_id::text, status FROM connections
         WHERE LEAST(requester_id, addressee_id) = LEAST($1::uuid, $2::uuid)
           AND GREATEST(requester_id, addressee_id) = GREATEST($1::uuid, $2::uuid)",
    )
    .bind(&user.user_id)
    .bind(&body.user_id)
    .fetch_optional(&state.db)
    .await?;

    match existing {
        // Already connected.
        Some((_, _, status)) if status == "accepted" => Ok(Json(json!({ "status": "connected" }))),
        // I already asked: asking again changes nothing.
        Some((_, requester, _)) if requester == user.user_id => {
            Ok(Json(json!({ "status": "pending" })))
        }
        // THEY already asked me. Asking back means "yes", so connect us.
        Some((id, _, _)) => {
            sqlx::query(
                "UPDATE connections SET status = 'accepted', responded_at = now() WHERE id = $1::uuid",
            )
            .bind(&id)
            .execute(&state.db)
            .await?;
            state.hub.send_to(&body.user_id, r#"{"type":"request"}"#);
            state.hub.send_to(&user.user_id, r#"{"type":"request"}"#);
            Ok(Json(json!({ "status": "connected" })))
        }
        // Brand new request.
        None => {
            let recent: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM connections
                 WHERE requester_id = $1::uuid AND created_at > now() - interval '1 hour'",
            )
            .bind(&user.user_id)
            .fetch_one(&state.db)
            .await?;
            if recent >= 20 {
                return Err(AppError::RateLimited("Too many requests. Please try again later."));
            }
            sqlx::query(
                "INSERT INTO connections (requester_id, addressee_id, status)
                 VALUES ($1::uuid, $2::uuid, 'pending') ON CONFLICT DO NOTHING",
            )
            .bind(&user.user_id)
            .bind(&body.user_id)
            .execute(&state.db)
            .await?;
            // Tell them live, so the Requests button shows the new count.
            state.hub.send_to(&body.user_id, r#"{"type":"request"}"#);
            Ok(Json(json!({ "status": "pending" })))
        }
    }
}

// ---------- POST /api/connection-requests/:id/accept ----------
// Only the person the request was SENT TO can accept it.
pub async fn accept_request(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, AppError> {
    if !looks_like_uuid(&id) {
        return Err(AppError::InvalidInput("Invalid request."));
    }
    let requester: Option<String> = sqlx::query_scalar(
        "UPDATE connections SET status = 'accepted', responded_at = now()
         WHERE id = $1::uuid AND addressee_id = $2::uuid AND status = 'pending'
         RETURNING requester_id::text",
    )
    .bind(&id)
    .bind(&user.user_id)
    .fetch_optional(&state.db)
    .await?;
    let Some(requester) = requester else {
        return Err(AppError::NotFound("Request not found."));
    };
    state.hub.send_to(&requester, r#"{"type":"request"}"#);
    Ok(Json(json!({ "ok": true })))
}

// ---------- DELETE /api/connection-requests/:id ----------
// One endpoint for: decline (receiver), cancel (sender), remove a connection (either side).
// Only the two people involved can delete it.
pub async fn delete_request(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, AppError> {
    if !looks_like_uuid(&id) {
        return Err(AppError::InvalidInput("Invalid request."));
    }
    let removed: Option<(String, String)> = sqlx::query_as(
        "DELETE FROM connections
         WHERE id = $1::uuid AND (requester_id = $2::uuid OR addressee_id = $2::uuid)
         RETURNING requester_id::text, addressee_id::text",
    )
    .bind(&id)
    .bind(&user.user_id)
    .fetch_optional(&state.db)
    .await?;
    if let Some((requester, addressee)) = removed {
        let other = if requester == user.user_id { addressee } else { requester };
        state.hub.send_to(&other, r#"{"type":"request"}"#);
    }
    Ok(Json(json!({ "ok": true })))
}
