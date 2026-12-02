use axum::{
    extract::{Path, Query, State},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::{
    chat::{
        can_message, clean_uuid, direct_key, membership, presence_of, to_message, MsgRow,
        is_blocked, PersonLite, Presence, MSG_SELECT,
    },
    discover::my_account,
    error::AppError,
    profile::avatar_url,
    session::AuthUser,
    settings::looks_like_uuid,
    AppState,
};

// ---------- GET /api/conversations : the chats list (1:1 chats and groups together) ----------

#[derive(Serialize)]
pub struct LastMessage {
    id: i64,
    kind: String,
    body: String,
    duration_ms: Option<i32>,
    sender_name: Option<String>,
    mine: bool,
    deleted: bool,
    created_at: String,
}

#[derive(Serialize)]
pub struct ConversationOut {
    id: String,
    kind: String, // "direct" or "group"
    title: String,
    avatar_url: Option<String>,
    member_count: i64,
    other: Option<PersonLite>, // only for 1:1 chats
    last_message: LastMessage,
    unread_count: i64,
    read_by_all: i64,      // everyone else has read up to here (blue ticks)
    delivered_to_all: i64, // everyone else has received up to here (grey double ticks)
}

#[derive(sqlx::FromRow)]
struct ConvRow {
    id: String,
    kind: String,
    name: Option<String>,
    other_id: Option<String>,
    display_name: Option<String>,
    username: Option<String>,
    avatar_file: Option<String>,
    show_presence: Option<String>,
    blocked: bool,
    last_deleted: bool,
    last_seen: Option<String>,
    last_id: i64,
    last_body: String,
    last_kind: String,
    last_duration: Option<i32>,
    last_sender: String,
    last_sender_name: Option<String>,
    last_at: String,
    unread: i64,
    min_read: i64,
    min_delivered: i64,
    member_count: i64,
}

pub async fn list_conversations(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Vec<ConversationOut>>, AppError> {
    // For a 1:1 chat we join "the other person"; for a group that join finds nobody (NULLs).
    // The LATERAL join fetches each chat's newest message that I am allowed to see.
    // Unread = messages from others newer than my read marker (system lines don't count).
    // min_read / min_delivered = the SLOWEST other member, so a tick only turns blue
    // when EVERYONE has read it.
    let rows: Vec<ConvRow> = sqlx::query_as(
        r#"SELECT cv.id::text AS id, cv.kind, cv.name,
                  ou.id::text AS other_id, ou.display_name, ou.username, ou.avatar_file,
                  ou.show_presence,
                  EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $1::uuid AND b.blocked_id = ou.id)
                          OR (b.blocker_id = ou.id AND b.blocked_id = $1::uuid)) AS blocked,
                  to_char(ou.last_seen_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS last_seen,
                  lm.id AS last_id, lm.body AS last_body, lm.kind AS last_kind,
                  lm.duration_ms AS last_duration, lm.sender_id::text AS last_sender,
                  lm.sender_name AS last_sender_name, lm.deleted AS last_deleted,
                  to_char(lm.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS last_at,
                  (SELECT COUNT(*) FROM messages m
                   WHERE m.conversation_id = cv.id AND m.id > me.last_read_id
                     AND m.sender_id <> $1::uuid AND m.kind <> 'system') AS unread,
                  COALESCE((SELECT MIN(x.last_read_id) FROM conversation_members x
                            WHERE x.conversation_id = cv.id AND x.user_id <> $1::uuid), 0) AS min_read,
                  COALESCE((SELECT MIN(x.last_delivered_id) FROM conversation_members x
                            WHERE x.conversation_id = cv.id AND x.user_id <> $1::uuid), 0) AS min_delivered,
                  (SELECT COUNT(*) FROM conversation_members x WHERE x.conversation_id = cv.id) AS member_count
           FROM conversation_members me
           JOIN conversations cv ON cv.id = me.conversation_id
           LEFT JOIN conversation_members om
                  ON om.conversation_id = cv.id AND om.user_id <> $1::uuid AND cv.kind = 'direct'
           LEFT JOIN users ou ON ou.id = om.user_id
           JOIN LATERAL (
                SELECT m.id, m.body, m.kind, m.duration_ms, m.sender_id, m.created_at,
                       (m.deleted_at IS NOT NULL) AS deleted, su.display_name AS sender_name
                FROM messages m JOIN users su ON su.id = m.sender_id
                WHERE m.conversation_id = cv.id AND m.id > me.joined_msg_id
                  AND NOT EXISTS (SELECT 1 FROM message_hidden h WHERE h.message_id = m.id AND h.user_id = $1::uuid)
                ORDER BY m.id DESC LIMIT 1
           ) lm ON true
           WHERE me.user_id = $1::uuid
           ORDER BY lm.id DESC"#,
    )
    .bind(&user.user_id)
    .fetch_all(&state.db)
    .await?;

    let mut out = Vec::with_capacity(rows.len());
    for r in rows {
        let ConvRow {
            id, kind, name, other_id, display_name, username, avatar_file, show_presence,
            last_seen, last_id, last_body, last_kind, last_duration, last_sender,
            last_sender_name, last_at, unread, min_read, min_delivered, member_count, blocked, last_deleted,
        } = r;

        let (title, avatar, other) = if kind == "direct" {
            let oid = other_id.unwrap_or_default();
            let presence = presence_of(
                &state,
                &oid,
                show_presence.as_deref().unwrap_or("everyone"),
                last_seen,
            );
            let presence = if blocked {
                Presence { visible: false, online: false, last_seen: None }
            } else {
                presence
            };
            let av = avatar_url(avatar_file);
            (
                display_name.clone().unwrap_or_else(|| "Bacbok user".to_string()),
                av.clone(),
                Some(PersonLite { id: oid, display_name, username, avatar_url: av, presence }),
            )
        } else {
            (name.unwrap_or_default(), None, None)
        };

        out.push(ConversationOut {
            id,
            kind,
            title,
            avatar_url: avatar,
            member_count,
            other,
            last_message: LastMessage {
                id: last_id,
                kind: last_kind,
                body: last_body,
                duration_ms: last_duration,
                sender_name: last_sender_name,
                mine: last_sender == user.user_id,
                deleted: last_deleted,
                created_at: last_at,
            },
            unread_count: unread,
            read_by_all: min_read,
            delivered_to_all: min_delivered,
        });
    }
    Ok(Json(out))
}

// ---------- POST /api/direct-chats : open (or create) my chat with someone ----------

#[derive(Deserialize)]
pub struct OpenBody {
    user_id: String,
}

pub async fn open_direct(
    State(state): State<AppState>,
    user: AuthUser,
    Json(body): Json<OpenBody>,
) -> Result<Json<Value>, AppError> {
    if !looks_like_uuid(&body.user_id) {
        return Err(AppError::InvalidInput("Invalid user."));
    }
    let target = body.user_id.to_lowercase();
    if target == user.user_id {
        return Err(AppError::InvalidInput("You can't message yourself."));
    }
    let (my_kind, profile_done) = my_account(&state.db, &user.user_id).await?;
    if !profile_done {
        return Err(AppError::InvalidInput("Finish setting up your profile first."));
    }

    // An existing chat can always be reopened (to read the history).
    let key = direct_key(&user.user_id, &target);
    let existing: Option<String> =
        sqlx::query_scalar("SELECT id::text FROM conversations WHERE direct_key = $1")
            .bind(&key)
            .fetch_optional(&state.db)
            .await?;
    if let Some(id) = existing {
        return Ok(Json(json!({ "conversation_id": id })));
    }

    // A NEW chat needs permission under the connection rules.
    if !can_message(&state.db, &user.user_id, &my_kind, &target).await? {
        return Err(AppError::Forbidden(
            "You can't message this person yet. Send a request first.",
        ));
    }

    // Create the chat and add both people, all-or-nothing (a transaction).
    let mut tx = state.db.begin().await?;
    let created: Option<String> = sqlx::query_scalar(
        "INSERT INTO conversations (kind, direct_key) VALUES ('direct', $1)
         ON CONFLICT (direct_key) DO NOTHING RETURNING id::text",
    )
    .bind(&key)
    .fetch_optional(&mut *tx)
    .await?;
    let id = match created {
        Some(id) => {
            sqlx::query(
                "INSERT INTO conversation_members (conversation_id, user_id)
                 VALUES ($1::uuid, $2::uuid), ($1::uuid, $3::uuid)",
            )
            .bind(&id)
            .bind(&user.user_id)
            .bind(&target)
            .execute(&mut *tx)
            .await?;
            id
        }
        None => sqlx::query_scalar("SELECT id::text FROM conversations WHERE direct_key = $1")
            .bind(&key)
            .fetch_one(&mut *tx)
            .await?,
    };
    tx.commit().await?;

    Ok(Json(json!({ "conversation_id": id })))
}

// ---------- GET /api/conversations/:id/messages : one chat's history ----------

#[derive(Deserialize)]
pub struct HistoryParams {
    before: Option<i64>, // "give me messages older than this id" (for "load earlier")
    limit: Option<i64>,
}

type MemberRow = (String, Option<String>, Option<String>, Option<String>, String, Option<String>);

pub async fn history(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Query(p): Query<HistoryParams>,
) -> Result<Json<Value>, AppError> {
    let cid = clean_uuid(&id)?;
    // Not a member? Same answer as "doesn't exist".
    let Some((_, joined)) = membership(&state.db, &cid, &user.user_id).await? else {
        return Err(AppError::NotFound("Conversation not found."));
    };
    let (kind, name): (String, Option<String>) =
        sqlx::query_as("SELECT kind, name FROM conversations WHERE id = $1::uuid")
            .bind(&cid)
            .fetch_one(&state.db)
            .await?;

    // Ask for one extra row to learn whether there is anything older.
    // A person who joined a group later only sees messages from when they joined.
    let limit = p.limit.unwrap_or(30).clamp(1, 100);
    let mut rows: Vec<MsgRow> = sqlx::query_as(&format!(
        "{MSG_SELECT}
         WHERE m.conversation_id = $1::uuid AND m.id > $4 AND ($2::bigint IS NULL OR m.id < $2)
           AND NOT EXISTS (SELECT 1 FROM message_hidden h WHERE h.message_id = m.id AND h.user_id = $5::uuid)
         ORDER BY m.id DESC LIMIT $3"
    ))
    .bind(&cid)
    .bind(p.before)
    .bind(limit + 1)
    .bind(joined)
    .bind(&user.user_id)
    .fetch_all(&state.db)
    .await?;
    let has_more = rows.len() as i64 > limit;
    rows.truncate(limit as usize);
    rows.reverse(); // oldest first, ready to display top to bottom

    // Everyone in the conversation (names for the bubbles), and the other person of a 1:1 chat.
    let members: Vec<MemberRow> = sqlx::query_as(
        r#"SELECT u.id::text, u.display_name, u.username, u.avatar_file, u.show_presence,
                  to_char(u.last_seen_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
           FROM conversation_members cm JOIN users u ON u.id = cm.user_id
           WHERE cm.conversation_id = $1::uuid
           ORDER BY lower(u.display_name)"#,
    )
    .bind(&cid)
    .fetch_all(&state.db)
    .await?;

    let mut other: Option<PersonLite> = None;
    let mut members_json = Vec::new();
    for (uid, display_name, username, avatar, show, seen) in members {
        let av = avatar_url(avatar);
        if kind == "direct" && uid != user.user_id {
            other = Some(PersonLite {
                presence: presence_of(&state, &uid, &show, seen),
                id: uid.clone(),
                display_name: display_name.clone(),
                username: username.clone(),
                avatar_url: av.clone(),
            });
        }
        members_json.push(json!({
            "id": uid, "display_name": display_name, "username": username, "avatar_url": av
        }));
    }

    // Blocked either way: hide their online status. blocked_by_me lets the app offer "Unblock".
    let mut blocked_by_me = false;
    if let Some(o) = other.as_mut() {
        if is_blocked(&state.db, &user.user_id, &o.id).await? {
            o.presence = Presence { visible: false, online: false, last_seen: None };
        }
        blocked_by_me = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM blocks WHERE blocker_id = $1::uuid AND blocked_id = $2::uuid)",
        )
        .bind(&user.user_id)
        .bind(&o.id)
        .fetch_one(&state.db)
        .await?;
    }

    // Per person: how far they have received and read. The app turns this into ticks.
    let receipts: Vec<(String, i64, i64)> = sqlx::query_as(
        "SELECT user_id::text, last_read_id, last_delivered_id FROM conversation_members
         WHERE conversation_id = $1::uuid AND user_id <> $2::uuid",
    )
    .bind(&cid)
    .bind(&user.user_id)
    .fetch_all(&state.db)
    .await?;
    let receipts_json: Vec<Value> = receipts
        .into_iter()
        .map(|(u, r, d)| json!({ "user_id": u, "read": r, "delivered": d }))
        .collect();

    // Can I send here? In a group: yes (I'm a member). In a 1:1 chat: only if the chat rule allows.
    let (my_kind, _) = my_account(&state.db, &user.user_id).await?;
    let can_send = match &other {
        Some(o) => can_message(&state.db, &user.user_id, &my_kind, &o.id).await?,
        None => true,
    };

    let title = if kind == "direct" {
        other.as_ref().and_then(|o| o.display_name.clone()).unwrap_or_default()
    } else {
        name.unwrap_or_default()
    };
    let messages: Vec<_> = rows.into_iter().map(|r| to_message(&cid, r)).collect();

    Ok(Json(json!({
        "kind": kind,
        "title": title,
        "members": members_json,
        "other": other,
        "receipts": receipts_json,
        "can_send": can_send,
        "blocked_by_me": blocked_by_me,
        "has_more": has_more,
        "messages": messages,
    })))
}
