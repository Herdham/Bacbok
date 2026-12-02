use axum::{
    body::Bytes,
    extract::{Path, Query, State},
    Json,
};
use rand::RngCore;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{
    chat::{
        can_message, clean_client_id, clean_uuid, fetch_message, other_members, MessageOut,
    },
    discover::my_account,
    error::AppError,
    session::AuthUser,
    AppState,
};

struct NewMessage {
    kind: &'static str,
    body: String,
    media_file: Option<String>,
    duration_ms: Option<i32>,
    client_id: Option<String>,
    reply_to: Option<i64>,
}

// Does every check, saves the message, and pushes it live to everyone in the chat.
// The bool says whether it was NEW (false = it was a retry of one we already stored).
async fn create_message(
    state: &AppState,
    user: &AuthUser,
    cid: &str,
    new: NewMessage,
) -> Result<(MessageOut, bool), AppError> {
    let others = other_members(&state.db, cid, &user.user_id).await?;
    if others.is_empty() {
        return Err(AppError::NotFound("Conversation not found."));
    }

    // At most 60 messages per minute per person (stops floods and scripts).
    let recent: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM messages
         WHERE sender_id = $1::uuid AND created_at > now() - interval '1 minute'",
    )
    .bind(&user.user_id)
    .fetch_one(&state.db)
    .await?;
    if recent >= 60 {
        return Err(AppError::RateLimited("You're sending messages too fast. Slow down a little."));
    }

    // In a 1:1 chat the connection rule is checked on EVERY message.
    // In a group, being a member is the permission.
    let conv_kind: String = sqlx::query_scalar("SELECT kind FROM conversations WHERE id = $1::uuid")
        .bind(cid)
        .fetch_one(&state.db)
        .await?;
    if conv_kind == "direct" {
        let (my_kind, _) = my_account(&state.db, &user.user_id).await?;
        if !can_message(&state.db, &user.user_id, &my_kind, &others[0]).await? {
            return Err(AppError::Forbidden("You can't message this person."));
        }
    }

    // A reply must point at a message in THIS conversation.
    if let Some(rid) = new.reply_to {
        let found: Option<i32> = sqlx::query_scalar(
            "SELECT 1 FROM messages WHERE id = $1 AND conversation_id = $2::uuid",
        )
        .bind(rid)
        .bind(cid)
        .fetch_optional(&state.db)
        .await?;
        if found.is_none() {
            return Err(AppError::InvalidInput("The message you replied to was not found."));
        }
    }

    // Save it. If this client_id was already saved (a retry), nothing is inserted.
    let inserted: Option<i64> = sqlx::query_scalar(
        "INSERT INTO messages (conversation_id, sender_id, kind, body, media_file, duration_ms, client_id, reply_to_id)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8)
         ON CONFLICT DO NOTHING
         RETURNING id",
    )
    .bind(cid)
    .bind(&user.user_id)
    .bind(new.kind)
    .bind(&new.body)
    .bind(&new.media_file)
    .bind(new.duration_ms)
    .bind(&new.client_id)
    .bind(new.reply_to)
    .fetch_optional(&state.db)
    .await?;

    let Some(mid) = inserted else {
        // Duplicate retry: hand back the message we already stored. No second push.
        let Some(client_id) = &new.client_id else {
            return Err(AppError::Internal);
        };
        let existing: i64 = sqlx::query_scalar(
            "SELECT id FROM messages WHERE sender_id = $1::uuid AND client_id = $2",
        )
        .bind(&user.user_id)
        .bind(client_id)
        .fetch_one(&state.db)
        .await?;
        return Ok((fetch_message(&state.db, cid, existing).await?, false));
    };

    let msg = fetch_message(&state.db, cid, mid).await?;

    // Push it live to everyone (the sender's other devices need it too).
    let event = json!({ "type": "message", "message": &msg }).to_string();
    state.hub.send_to(&user.user_id, &event);
    for other in &others {
        // If that person's device got it live, it is DELIVERED to them:
        // remember it and tell the sender (the grey double tick).
        if state.hub.send_to(other, &event) > 0 {
            sqlx::query(
                "UPDATE conversation_members SET last_delivered_id = GREATEST(last_delivered_id, $3)
                 WHERE conversation_id = $1::uuid AND user_id = $2::uuid",
            )
            .bind(cid)
            .bind(other)
            .bind(mid)
            .execute(&state.db)
            .await?;
            let delivered = json!({
                "type": "delivered", "conversation_id": cid, "user_id": other, "up_to": mid
            })
            .to_string();
            state.hub.send_to(&user.user_id, &delivered);
        }
    }

    Ok((msg, true))
}

// ---------- POST /api/conversations/:id/messages : send text ----------

#[derive(Deserialize)]
pub struct SendBody {
    body: String,
    client_id: Option<String>,
    reply_to: Option<i64>,
}

pub async fn send_message(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(b): Json<SendBody>,
) -> Result<Json<MessageOut>, AppError> {
    let cid = clean_uuid(&id)?;

    let body = b.body.trim().to_string();
    if body.is_empty() {
        return Err(AppError::InvalidInput("Message can't be empty."));
    }
    if body.chars().count() > 4000 {
        return Err(AppError::InvalidInput("Message is too long (max 4000 characters)."));
    }
    let client_id = clean_client_id(b.client_id)?;

    let (msg, _) = create_message(
        &state,
        &user,
        &cid,
        NewMessage { kind: "text", body, media_file: None, duration_ms: None, client_id, reply_to: b.reply_to },
    )
    .await?;
    Ok(Json(msg))
}

// ---------- POST /api/conversations/:id/voice : send a voice note ----------
// The request body IS the audio recording (the browser's MediaRecorder output).

#[derive(Deserialize)]
pub struct VoiceParams {
    duration_ms: Option<i32>,
    client_id: Option<String>,
    reply_to: Option<i64>,
}

// Look at the first bytes to see what the file REALLY is (never trust the name).
// WebM (Chrome/Android), Ogg (Firefox), MP4/M4A (Safari/iPhone).
fn audio_ext(b: &[u8]) -> Option<&'static str> {
    if b.starts_with(&[0x1A, 0x45, 0xDF, 0xA3]) {
        Some("webm")
    } else if b.starts_with(b"OggS") {
        Some("ogg")
    } else if b.len() > 12 && &b[4..8] == b"ftyp" {
        Some("m4a")
    } else {
        None
    }
}

fn random_name() -> String {
    let mut bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

pub async fn send_voice(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Query(p): Query<VoiceParams>,
    body: Bytes,
) -> Result<Json<MessageOut>, AppError> {
    let cid = clean_uuid(&id)?;
    if body.len() > 5_000_000 {
        return Err(AppError::InvalidInput("Voice message is too large."));
    }
    let ext = audio_ext(&body).ok_or(AppError::InvalidInput("Unsupported audio format."))?;
    let duration = p.duration_ms.unwrap_or(0).clamp(0, 300_000); // 5 minutes at most
    if duration < 500 {
        return Err(AppError::InvalidInput("Voice message is too short."));
    }
    let client_id = clean_client_id(p.client_id)?;

    // Save the audio with a random, unguessable name.
    let file = format!("{}.{ext}", random_name());
    let path = format!("{}/voice/{file}", state.upload_dir);
    if let Err(e) = tokio::fs::write(&path, &body).await {
        tracing::error!("could not save voice note: {e}");
        return Err(AppError::Internal);
    }

    let result = create_message(
        &state,
        &user,
        &cid,
        NewMessage {
            kind: "voice",
            body: String::new(),
            media_file: Some(file),
            duration_ms: Some(duration),
            client_id,
            reply_to: p.reply_to,
        },
    )
    .await;

    match result {
        Ok((msg, true)) => Ok(Json(msg)),
        // A retry we already stored, or a rejected message: don't keep the extra file.
        Ok((msg, false)) => {
            let _ = tokio::fs::remove_file(&path).await;
            Ok(Json(msg))
        }
        Err(e) => {
            let _ = tokio::fs::remove_file(&path).await;
            Err(e)
        }
    }
}

// ---------- POST /api/conversations/:id/read : "I have read up to message N" ----------

#[derive(Deserialize)]
pub struct ReadBody {
    up_to: i64,
}

pub async fn mark_read(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(b): Json<ReadBody>,
) -> Result<Json<Value>, AppError> {
    let cid = clean_uuid(&id)?;
    let others = other_members(&state.db, &cid, &user.user_id).await?;
    if others.is_empty() {
        return Err(AppError::NotFound("Conversation not found."));
    }

    // The marker only moves forward, never past the newest real message.
    // Reading a message also means it was delivered.
    let moved: Option<i64> = sqlx::query_scalar(
        "WITH mx AS (SELECT COALESCE(MAX(id), 0) AS v FROM messages WHERE conversation_id = $1::uuid)
         UPDATE conversation_members cm
         SET last_read_id = LEAST($3, mx.v),
             last_delivered_id = GREATEST(cm.last_delivered_id, LEAST($3, mx.v))
         FROM mx
         WHERE cm.conversation_id = $1::uuid AND cm.user_id = $2::uuid
           AND cm.last_read_id < LEAST($3, mx.v)
         RETURNING cm.last_read_id",
    )
    .bind(&cid)
    .bind(&user.user_id)
    .bind(b.up_to)
    .fetch_optional(&state.db)
    .await?;

    // Tell everyone else live, so their ticks can turn blue.
    if let Some(up_to) = moved {
        let event = json!({
            "type": "read", "conversation_id": cid, "user_id": user.user_id, "up_to": up_to
        })
        .to_string();
        for other in others {
            state.hub.send_to(&other, &event);
        }
    }
    Ok(Json(json!({ "ok": true })))
}

// ---------- DELETE /api/messages/:id?scope=me|everyone ----------
//   me       -> hides it for me only (anyone in the chat may do this)
//   everyone -> wipes it for all; only the sender, and only within 48 hours

#[derive(Deserialize)]
pub struct DeleteParams {
    scope: Option<String>,
}

pub async fn delete_message(
    State(state): State<AppState>,
    user: AuthUser,
    Path(mid): Path<i64>,
    Query(p): Query<DeleteParams>,
) -> Result<Json<Value>, AppError> {
    // The join to conversation_members is also the membership check.
    let row: Option<(String, String, String, Option<String>, bool)> = sqlx::query_as(
        "SELECT m.conversation_id::text, m.sender_id::text, m.kind, m.media_file, (m.deleted_at IS NOT NULL)
         FROM messages m
         JOIN conversation_members cm
           ON cm.conversation_id = m.conversation_id AND cm.user_id = $2::uuid
         WHERE m.id = $1",
    )
    .bind(mid)
    .bind(&user.user_id)
    .fetch_optional(&state.db)
    .await?;
    let Some((cid, sender, kind, media, already)) = row else {
        return Err(AppError::NotFound("Message not found."));
    };
    if kind == "system" {
        return Err(AppError::InvalidInput("System messages can't be deleted."));
    }

    match p.scope.as_deref().unwrap_or("me") {
        "me" => {
            sqlx::query(
                "INSERT INTO message_hidden (message_id, user_id) VALUES ($1, $2::uuid) ON CONFLICT DO NOTHING",
            )
            .bind(mid)
            .bind(&user.user_id)
            .execute(&state.db)
            .await?;
        }
        "everyone" => {
            if sender != user.user_id {
                return Err(AppError::Forbidden("You can only delete your own messages for everyone."));
            }
            if already {
                return Ok(Json(json!({ "ok": true })));
            }
            let done = sqlx::query(
                "UPDATE messages SET deleted_at = now(), body = '', media_file = NULL, duration_ms = NULL
                 WHERE id = $1 AND sender_id = $2::uuid AND deleted_at IS NULL
                   AND created_at > now() - interval '48 hours'",
            )
            .bind(mid)
            .bind(&user.user_id)
            .execute(&state.db)
            .await?
            .rows_affected();
            if done == 0 {
                return Err(AppError::Forbidden("It's too late to delete this for everyone."));
            }

            // A voice note's audio file goes too.
            if let Some(f) = media {
                if !f.contains('/') && !f.contains("..") {
                    let _ = tokio::fs::remove_file(format!("{}/voice/{f}", state.upload_dir)).await;
                }
            }
            // Tell everyone in the chat live.
            let members: Vec<String> = sqlx::query_scalar(
                "SELECT user_id::text FROM conversation_members WHERE conversation_id = $1::uuid",
            )
            .bind(&cid)
            .fetch_all(&state.db)
            .await?;
            let event = json!({ "type": "deleted", "conversation_id": cid, "message_id": mid }).to_string();
            for member in members {
                state.hub.send_to(&member, &event);
            }
        }
        _ => return Err(AppError::InvalidInput("Invalid delete option.")),
    }
    Ok(Json(json!({ "ok": true })))
}
