use axum::{
    extract::{Path, State},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::PgPool;

use crate::{
    chat::{can_message, clean_uuid, fetch_message, membership},
    discover::my_account,
    error::AppError,
    profile::avatar_url,
    session::AuthUser,
    settings::looks_like_uuid,
    AppState,
};

pub const MAX_MEMBERS: i64 = 50;

pub async fn display_name(db: &PgPool, id: &str) -> Result<String, sqlx::Error> {
    sqlx::query_scalar("SELECT COALESCE(display_name, 'Someone') FROM users WHERE id = $1::uuid")
        .bind(id)
        .fetch_one(db)
        .await
}

// A centred line in the chat: "Musa added Aisha". It is a normal message (kind = 'system'),
// so it is saved, ordered and delivered like any other.
pub async fn post_system(
    state: &AppState,
    cid: &str,
    actor: &str,
    text: &str,
) -> Result<(), AppError> {
    let mid: i64 = sqlx::query_scalar(
        "INSERT INTO messages (conversation_id, sender_id, kind, body)
         VALUES ($1::uuid, $2::uuid, 'system', $3) RETURNING id",
    )
    .bind(cid)
    .bind(actor)
    .bind(text)
    .fetch_one(&state.db)
    .await?;
    let msg = fetch_message(&state.db, cid, mid).await?;
    let event = json!({ "type": "message", "message": &msg }).to_string();

    let members: Vec<String> = sqlx::query_scalar(
        "SELECT user_id::text FROM conversation_members WHERE conversation_id = $1::uuid",
    )
    .bind(cid)
    .fetch_all(&state.db)
    .await?;
    for member in members {
        state.hub.send_to(&member, &event);
    }
    Ok(())
}

// Clean a list of ids from the app: valid, lowercase, no duplicates.
pub fn clean_ids(raw: &[String]) -> Vec<String> {
    let mut ids: Vec<String> = raw
        .iter()
        .filter(|s| looks_like_uuid(s))
        .map(|s| s.to_lowercase())
        .collect();
    ids.sort();
    ids.dedup();
    ids
}

// ---------- GET /api/group-candidates : people I can add to a group ----------
// Everyone I'm connected to, everyone from my contacts, and people I already chat with.
// (The chat rule is checked again when the group is created.)
pub async fn candidates(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Vec<Value>>, AppError> {
    let rows: Vec<(String, Option<String>, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT u.id::text, u.display_name, u.username, u.avatar_file
         FROM users u
         WHERE u.id <> $1::uuid AND u.display_name IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $1::uuid AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = $1::uuid))
           AND (
             u.id IN (SELECT CASE WHEN requester_id = $1::uuid THEN addressee_id ELSE requester_id END
                      FROM connections
                      WHERE status = 'accepted' AND (requester_id = $1::uuid OR addressee_id = $1::uuid))
             OR u.id IN (SELECT contact_id FROM contacts WHERE owner_id = $1::uuid)
             OR u.id IN (SELECT om.user_id
                         FROM conversation_members me
                         JOIN conversations c ON c.id = me.conversation_id AND c.kind = 'direct'
                         JOIN conversation_members om
                           ON om.conversation_id = me.conversation_id AND om.user_id <> me.user_id
                         WHERE me.user_id = $1::uuid)
           )
         ORDER BY lower(u.display_name)
         LIMIT 300",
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

// ---------- POST /api/groups : create a group ----------

#[derive(Deserialize)]
pub struct CreateBody {
    name: String,
    member_ids: Vec<String>,
}

pub async fn create_group(
    State(state): State<AppState>,
    user: AuthUser,
    Json(b): Json<CreateBody>,
) -> Result<Json<Value>, AppError> {
    let name = b.name.trim().to_string();
    if name.is_empty() || name.chars().count() > 60 {
        return Err(AppError::InvalidInput("Group name must be 1-60 characters."));
    }
    let mut ids = clean_ids(&b.member_ids);
    ids.retain(|id| *id != user.user_id);
    if ids.is_empty() {
        return Err(AppError::InvalidInput("Pick at least one person."));
    }
    if ids.len() as i64 + 1 > MAX_MEMBERS {
        return Err(AppError::InvalidInput("A group can have up to 50 people."));
    }

    let (my_kind, profile_done) = my_account(&state.db, &user.user_id).await?;
    if !profile_done {
        return Err(AppError::InvalidInput("Finish setting up your profile first."));
    }
    let recent: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM conversations
         WHERE created_by = $1::uuid AND kind = 'group' AND created_at > now() - interval '1 hour'",
    )
    .bind(&user.user_id)
    .fetch_one(&state.db)
    .await?;
    if recent >= 10 {
        return Err(AppError::RateLimited("You're creating groups too fast. Try again later."));
    }

    // Everyone must be someone I am allowed to message.
    for id in &ids {
        if !can_message(&state.db, &user.user_id, &my_kind, id).await? {
            return Err(AppError::Forbidden(
                "You can't add some of these people. Send them a request first.",
            ));
        }
    }

    // Create the group and its members, all-or-nothing. I become the admin.
    let mut tx = state.db.begin().await?;
    let cid: String = sqlx::query_scalar(
        "INSERT INTO conversations (kind, name, created_by) VALUES ('group', $1, $2::uuid)
         RETURNING id::text",
    )
    .bind(&name)
    .bind(&user.user_id)
    .fetch_one(&mut *tx)
    .await?;
    sqlx::query(
        "INSERT INTO conversation_members (conversation_id, user_id, role)
         VALUES ($1::uuid, $2::uuid, 'admin')",
    )
    .bind(&cid)
    .bind(&user.user_id)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "INSERT INTO conversation_members (conversation_id, user_id)
         SELECT $1::uuid, t.u::uuid FROM unnest($2::text[]) AS t(u)",
    )
    .bind(&cid)
    .bind(&ids)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;

    let me = display_name(&state.db, &user.user_id).await?;
    post_system(&state, &cid, &user.user_id, &format!("{me} created the group")).await?;
    Ok(Json(json!({ "conversation_id": cid })))
}

// ---------- GET /api/groups/:id : the group info screen ----------

pub async fn group_info(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, AppError> {
    let cid = clean_uuid(&id)?;
    let Some((my_role, _)) = membership(&state.db, &cid, &user.user_id).await? else {
        return Err(AppError::NotFound("Group not found."));
    };
    let name: Option<String> = sqlx::query_scalar(
        "SELECT COALESCE(name, '') FROM conversations WHERE id = $1::uuid AND kind = 'group'",
    )
    .bind(&cid)
    .fetch_optional(&state.db)
    .await?;
    let Some(name) = name else {
        return Err(AppError::NotFound("Group not found."));
    };

    let rows: Vec<(String, Option<String>, Option<String>, Option<String>, String)> = sqlx::query_as(
        "SELECT u.id::text, u.display_name, u.username, u.avatar_file, cm.role
         FROM conversation_members cm JOIN users u ON u.id = cm.user_id
         WHERE cm.conversation_id = $1::uuid
         ORDER BY (cm.role = 'admin') DESC, lower(u.display_name)",
    )
    .bind(&cid)
    .fetch_all(&state.db)
    .await?;
    let members: Vec<Value> = rows
        .into_iter()
        .map(|(id, dn, un, av, role)| {
            json!({ "id": id, "display_name": dn, "username": un, "avatar_url": avatar_url(av), "role": role })
        })
        .collect();

    Ok(Json(json!({ "id": cid, "name": name, "me": user.user_id, "my_role": my_role, "members": members })))
}
