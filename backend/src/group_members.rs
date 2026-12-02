use axum::{
    extract::{Path, State},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{
    chat::{can_message, clean_uuid, membership},
    discover::my_account,
    error::AppError,
    groups::{clean_ids, display_name, post_system, MAX_MEMBERS},
    session::AuthUser,
    settings::looks_like_uuid,
    AppState,
};

// Only admins may change a group. (In a 1:1 chat everyone is a plain member,
// so this also stops these endpoints working on direct chats.)
async fn require_admin(state: &AppState, cid: &str, me: &str) -> Result<(), AppError> {
    match membership(&state.db, cid, me).await? {
        Some((role, _)) if role == "admin" => Ok(()),
        Some(_) => Err(AppError::Forbidden("Only group admins can do that.")),
        None => Err(AppError::NotFound("Group not found.")),
    }
}

// ---------- PUT /api/groups/:id : rename ----------

#[derive(Deserialize)]
pub struct RenameBody {
    name: String,
}

pub async fn rename(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(b): Json<RenameBody>,
) -> Result<Json<Value>, AppError> {
    let cid = clean_uuid(&id)?;
    require_admin(&state, &cid, &user.user_id).await?;
    let name = b.name.trim().to_string();
    if name.is_empty() || name.chars().count() > 60 {
        return Err(AppError::InvalidInput("Group name must be 1-60 characters."));
    }
    sqlx::query("UPDATE conversations SET name = $2 WHERE id = $1::uuid")
        .bind(&cid)
        .bind(&name)
        .execute(&state.db)
        .await?;
    let me = display_name(&state.db, &user.user_id).await?;
    post_system(&state, &cid, &user.user_id, &format!("{me} renamed the group to \"{name}\"")).await?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- POST /api/groups/:id/members : add people ----------

#[derive(Deserialize)]
pub struct AddBody {
    user_ids: Vec<String>,
}

pub async fn add_members(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(b): Json<AddBody>,
) -> Result<Json<Value>, AppError> {
    let cid = clean_uuid(&id)?;
    require_admin(&state, &cid, &user.user_id).await?;

    let ids = clean_ids(&b.user_ids);
    if ids.is_empty() {
        return Err(AppError::InvalidInput("Pick at least one person."));
    }
    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM conversation_members WHERE conversation_id = $1::uuid",
    )
    .bind(&cid)
    .fetch_one(&state.db)
    .await?;
    if count + ids.len() as i64 > MAX_MEMBERS {
        return Err(AppError::InvalidInput("A group can have up to 50 people."));
    }

    let (my_kind, _) = my_account(&state.db, &user.user_id).await?;
    for target in &ids {
        if !can_message(&state.db, &user.user_id, &my_kind, target).await? {
            return Err(AppError::Forbidden(
                "You can't add some of these people. Send them a request first.",
            ));
        }
    }

    // New members start "caught up": they only see messages from this moment on.
    let added: Vec<String> = sqlx::query_scalar(
        "INSERT INTO conversation_members (conversation_id, user_id, last_read_id, last_delivered_id, joined_msg_id)
         SELECT $1::uuid, t.u::uuid, m.mx, m.mx, m.mx
         FROM unnest($2::text[]) AS t(u),
              (SELECT COALESCE(MAX(id), 0) AS mx FROM messages WHERE conversation_id = $1::uuid) m
         ON CONFLICT DO NOTHING
         RETURNING user_id::text",
    )
    .bind(&cid)
    .bind(&ids)
    .fetch_all(&state.db)
    .await?;

    if !added.is_empty() {
        let mut names = Vec::new();
        for uid in &added {
            names.push(display_name(&state.db, uid).await?);
        }
        let me = display_name(&state.db, &user.user_id).await?;
        post_system(&state, &cid, &user.user_id, &format!("{me} added {}", names.join(", "))).await?;
    }
    Ok(Json(json!({ "added": added.len() })))
}

// ---------- DELETE /api/groups/:id/members/:uid : remove someone ----------

pub async fn remove_member(
    State(state): State<AppState>,
    user: AuthUser,
    Path((id, uid)): Path<(String, String)>,
) -> Result<Json<Value>, AppError> {
    let cid = clean_uuid(&id)?;
    require_admin(&state, &cid, &user.user_id).await?;
    if !looks_like_uuid(&uid) {
        return Err(AppError::InvalidInput("Invalid user."));
    }
    let uid = uid.to_lowercase();
    if uid == user.user_id {
        return Err(AppError::InvalidInput("Use Leave group to leave."));
    }
    if membership(&state.db, &cid, &uid).await?.is_none() {
        return Err(AppError::NotFound("That person isn't in this group."));
    }

    // Post the notice BEFORE removing, so the removed person's app also hears about it.
    let me = display_name(&state.db, &user.user_id).await?;
    let them = display_name(&state.db, &uid).await?;
    post_system(&state, &cid, &user.user_id, &format!("{me} removed {them}")).await?;
    sqlx::query("DELETE FROM conversation_members WHERE conversation_id = $1::uuid AND user_id = $2::uuid")
        .bind(&cid)
        .bind(&uid)
        .execute(&state.db)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- PUT /api/groups/:id/members/:uid : make admin / remove admin ----------

#[derive(Deserialize)]
pub struct RoleBody {
    role: String,
}

pub async fn set_role(
    State(state): State<AppState>,
    user: AuthUser,
    Path((id, uid)): Path<(String, String)>,
    Json(b): Json<RoleBody>,
) -> Result<Json<Value>, AppError> {
    let cid = clean_uuid(&id)?;
    require_admin(&state, &cid, &user.user_id).await?;
    if !looks_like_uuid(&uid) || (b.role != "admin" && b.role != "member") {
        return Err(AppError::InvalidInput("Invalid request."));
    }
    let uid = uid.to_lowercase();
    if uid == user.user_id {
        return Err(AppError::InvalidInput("You can't change your own role."));
    }
    let changed = sqlx::query(
        "UPDATE conversation_members SET role = $3 WHERE conversation_id = $1::uuid AND user_id = $2::uuid",
    )
    .bind(&cid)
    .bind(&uid)
    .bind(&b.role)
    .execute(&state.db)
    .await?
    .rows_affected();
    if changed == 0 {
        return Err(AppError::NotFound("That person isn't in this group."));
    }
    if b.role == "admin" {
        let them = display_name(&state.db, &uid).await?;
        post_system(&state, &cid, &user.user_id, &format!("{them} is now an admin")).await?;
    }
    Ok(Json(json!({ "ok": true })))
}

// ---------- POST /api/groups/:id/leave ----------

pub async fn leave(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, AppError> {
    let cid = clean_uuid(&id)?;
    if membership(&state.db, &cid, &user.user_id).await?.is_none() {
        return Err(AppError::NotFound("Group not found."));
    }
    let kind: String = sqlx::query_scalar("SELECT kind FROM conversations WHERE id = $1::uuid")
        .bind(&cid)
        .fetch_one(&state.db)
        .await?;
    if kind != "group" {
        return Err(AppError::InvalidInput("You can't leave a one-to-one chat."));
    }

    let me = display_name(&state.db, &user.user_id).await?;
    post_system(&state, &cid, &user.user_id, &format!("{me} left")).await?;
    sqlx::query("DELETE FROM conversation_members WHERE conversation_id = $1::uuid AND user_id = $2::uuid")
        .bind(&cid)
        .bind(&user.user_id)
        .execute(&state.db)
        .await?;

    // Nobody left? Remove the group. Admins all gone? The longest-standing member takes over.
    let left: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM conversation_members WHERE conversation_id = $1::uuid",
    )
    .bind(&cid)
    .fetch_one(&state.db)
    .await?;
    if left == 0 {
        sqlx::query("DELETE FROM conversations WHERE id = $1::uuid")
            .bind(&cid)
            .execute(&state.db)
            .await?;
    } else {
        let admins: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM conversation_members WHERE conversation_id = $1::uuid AND role = 'admin'",
        )
        .bind(&cid)
        .fetch_one(&state.db)
        .await?;
        if admins == 0 {
            sqlx::query(
                "UPDATE conversation_members SET role = 'admin'
                 WHERE conversation_id = $1::uuid
                   AND user_id = (SELECT user_id FROM conversation_members
                                  WHERE conversation_id = $1::uuid ORDER BY joined_at LIMIT 1)",
            )
            .bind(&cid)
            .execute(&state.db)
            .await?;
        }
    }
    Ok(Json(json!({ "ok": true })))
}
