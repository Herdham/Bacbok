use serde::Serialize;
use sqlx::PgPool;

use crate::{error::AppError, settings::looks_like_uuid, AppState};

// Shared helpers and shapes for everything chat related (1:1 chats AND groups).

pub fn clean_uuid(raw: &str) -> Result<String, AppError> {
    if !looks_like_uuid(raw) {
        return Err(AppError::NotFound("Conversation not found."));
    }
    Ok(raw.to_lowercase())
}

// Two people, one chat: sort the ids so A+B and B+A produce the same key.
pub fn direct_key(a: &str, b: &str) -> String {
    if a < b {
        format!("{a}:{b}")
    } else {
        format!("{b}:{a}")
    }
}

pub fn clean_client_id(raw: Option<String>) -> Result<Option<String>, AppError> {
    match raw {
        Some(c)
            if (1..=64).contains(&c.len())
                && c.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '_') =>
        {
            Ok(Some(c))
        }
        Some(_) => Err(AppError::InvalidInput("Invalid client id.")),
        None => Ok(None),
    }
}

// Everyone ELSE in a conversation. Empty means "I am not a member" (or it doesn't exist).
pub async fn other_members(
    db: &PgPool,
    conversation: &str,
    me: &str,
) -> Result<Vec<String>, sqlx::Error> {
    sqlx::query_scalar(
        "SELECT om.user_id::text
         FROM conversation_members me
         JOIN conversation_members om
           ON om.conversation_id = me.conversation_id AND om.user_id <> me.user_id
         WHERE me.conversation_id = $1::uuid AND me.user_id = $2::uuid",
    )
    .bind(conversation)
    .bind(me)
    .fetch_all(db)
    .await
}

// My (role, first message I may see) in a conversation. None = not a member.
pub async fn membership(
    db: &PgPool,
    conversation: &str,
    me: &str,
) -> Result<Option<(String, i64)>, sqlx::Error> {
    sqlx::query_as(
        "SELECT role, joined_msg_id FROM conversation_members
         WHERE conversation_id = $1::uuid AND user_id = $2::uuid",
    )
    .bind(conversation)
    .bind(me)
    .fetch_optional(db)
    .await
}

// THE CHAT RULE from Part 6, checked again on EVERY direct message so privacy changes
// take effect immediately (and used when adding people to a group):
//   connected  -> always allowed
//   otherwise  -> same network AND they accept messages from everyone AND they can be found
pub async fn can_message(
    db: &PgPool,
    me: &str,
    my_kind: &str,
    target: &str,
) -> Result<bool, sqlx::Error> {
    let allowed: Option<bool> = sqlx::query_scalar(
        "SELECT (COALESCE(c.status = 'accepted', false)
             OR (u.kind = $3 AND u.message_me = 'everyone' AND u.find_me = 'everyone'))
            AND NOT EXISTS (SELECT 1 FROM blocks b
                            WHERE (b.blocker_id = $1::uuid AND b.blocked_id = u.id)
                               OR (b.blocker_id = u.id AND b.blocked_id = $1::uuid))
         FROM users u
         LEFT JOIN connections c
           ON LEAST(c.requester_id, c.addressee_id) = LEAST(u.id, $1::uuid)
          AND GREATEST(c.requester_id, c.addressee_id) = GREATEST(u.id, $1::uuid)
         WHERE u.id = $2::uuid AND u.display_name IS NOT NULL",
    )
    .bind(me)
    .bind(target)
    .bind(my_kind)
    .fetch_optional(db)
    .await?;
    Ok(allowed.unwrap_or(false))
}

// ---------- Shapes sent to the app ----------

// The small quote shown inside a reply bubble.
#[derive(Serialize)]
pub struct ReplyOut {
    pub id: i64,
    pub sender_id: String,
    pub kind: String,
    pub body: String,
}

#[derive(Serialize)]
pub struct MessageOut {
    pub id: i64,
    pub conversation_id: String,
    pub sender_id: String,
    pub sender_name: Option<String>,
    pub kind: String, // "text", "voice" or "system"
    pub body: String,
    pub media_url: Option<String>,
    pub duration_ms: Option<i32>,
    pub created_at: String,
    pub client_id: Option<String>,
    pub reply_to: Option<ReplyOut>,
    pub deleted: bool, // wiped by the sender ("This message was deleted")
}

// Online status of someone. If they chose to hide it, visible is false and the app shows no dot.
#[derive(Serialize)]
pub struct Presence {
    pub visible: bool,
    pub online: bool,
    pub last_seen: Option<String>,
}

pub fn presence_of(state: &AppState, user_id: &str, show: &str, last_seen: Option<String>) -> Presence {
    if show != "everyone" {
        return Presence { visible: false, online: false, last_seen: None };
    }
    Presence { visible: true, online: state.hub.is_online(user_id), last_seen }
}

#[derive(Serialize)]
pub struct PersonLite {
    pub id: String,
    pub display_name: Option<String>,
    pub username: Option<String>,
    pub avatar_url: Option<String>,
    pub presence: Presence,
}

// The ONE query shape for reading messages (with the sender's name and the message replied to).
pub const MSG_SELECT: &str = r#"SELECT m.id, m.sender_id::text, su.display_name, m.kind, m.body,
        m.media_file, m.duration_ms,
        to_char(m.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), m.client_id,
        (m.deleted_at IS NOT NULL),
        r.id, r.sender_id::text, r.kind, LEFT(r.body, 120)
    FROM messages m
    JOIN users su ON su.id = m.sender_id
    LEFT JOIN messages r ON r.id = m.reply_to_id"#;

pub type MsgRow = (
    i64,
    String,
    Option<String>,
    String,
    String,
    Option<String>,
    Option<i32>,
    String,
    Option<String>,
    bool,
    Option<i64>,
    Option<String>,
    Option<String>,
    Option<String>,
);

pub fn to_message(conversation_id: &str, row: MsgRow) -> MessageOut {
    let (id, sender_id, sender_name, kind, body, media, duration_ms, created_at, client_id, deleted, rid, rsender, rkind, rbody) = row;
    let reply_to = match (rid, rsender, rkind, rbody) {
        (Some(id), Some(sender_id), Some(kind), Some(body)) => {
            Some(ReplyOut { id, sender_id, kind, body })
        }
        _ => None,
    };
    MessageOut {
        id,
        conversation_id: conversation_id.to_string(),
        sender_id,
        sender_name,
        kind,
        body,
        media_url: media.map(|f| format!("/api/uploads/voice/{f}")),
        duration_ms,
        created_at,
        client_id,
        reply_to,
        deleted,
    }
}

pub async fn fetch_message(db: &PgPool, cid: &str, id: i64) -> Result<MessageOut, sqlx::Error> {
    let row: MsgRow = sqlx::query_as(&format!("{MSG_SELECT} WHERE m.id = $1"))
        .bind(id)
        .fetch_one(db)
        .await?;
    Ok(to_message(cid, row))
}

// Has either of us blocked the other?
pub async fn is_blocked(db: &PgPool, a: &str, b: &str) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM blocks
                        WHERE (blocker_id = $1::uuid AND blocked_id = $2::uuid)
                           OR (blocker_id = $2::uuid AND blocked_id = $1::uuid))",
    )
    .bind(a)
    .bind(b)
    .fetch_one(db)
    .await
}
