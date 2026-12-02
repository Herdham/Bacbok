use axum::{
    extract::{Path, State},
    Json,
};
use serde::Serialize;
use serde_json::{json, Value};
use sqlx::PgPool;

use crate::{
    chat::is_blocked,
    discover::{my_account, relation_and_action},
    error::AppError,
    profile::avatar_url,
    session::AuthUser,
    settings::looks_like_uuid,
    AppState,
};

// Who may viewer see? Themselves, anyone who allows being found, and people they are
// already connected to or following. A hidden account ("Nobody can find me") stays hidden.
async fn visible(db: &PgPool, viewer: &str, target: &str) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(
        "SELECT EXISTS (
            SELECT 1 FROM users u
            LEFT JOIN connections c
              ON LEAST(c.requester_id, c.addressee_id) = LEAST(u.id, $1::uuid)
             AND GREATEST(c.requester_id, c.addressee_id) = GREATEST(u.id, $1::uuid)
            WHERE u.id = $2::uuid AND u.display_name IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = u.id AND b.blocked_id = $1::uuid)
              AND (u.id = $1::uuid OR u.find_me = 'everyone' OR c.status = 'accepted'
                   OR EXISTS (SELECT 1 FROM follows f
                              WHERE f.follower_id = $1::uuid AND f.followee_id = u.id))
        )",
    )
    .bind(viewer)
    .bind(target)
    .fetch_one(db)
    .await
}

// Same "not found" for "no such user" and "hidden user", so nobody can tell them apart.
fn clean_id(raw: &str) -> Result<String, AppError> {
    if !looks_like_uuid(raw) {
        return Err(AppError::NotFound("Profile not found."));
    }
    Ok(raw.to_lowercase())
}

// ---------- GET /api/users/:id : a profile page ----------

#[derive(Serialize)]
pub struct ProfileOut {
    id: String,
    display_name: Option<String>,
    username: Option<String>,
    bio: Option<String>,
    avatar_url: Option<String>,
    kind: String,
    is_me: bool,
    posts_count: i64,
    followers_count: i64,
    following_count: i64,
    i_follow: bool,    // do I follow them?
    follows_me: bool,  // do they follow me? (the button then says "Follow back")
    relation: &'static str,
    action: &'static str, // the chat rule from Part 6: message | request | pending | accept
    connection_id: Option<String>,
    blocked_by_me: bool, // I blocked them: the app offers "Unblock"
}

type ProfileRow = (
    String,
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
    String,
    i64,
    i64,
    bool,
    bool,
    Option<String>,
    Option<String>,
    Option<bool>,
    bool,
);

pub async fn get_profile(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<ProfileOut>, AppError> {
    let id = clean_id(&id)?;
    let (my_kind, _) = my_account(&state.db, &user.user_id).await?;
    if !visible(&state.db, &user.user_id, &id).await? {
        return Err(AppError::NotFound("Profile not found."));
    }

    let row: ProfileRow = sqlx::query_as(
        "SELECT u.kind, u.display_name, u.username, u.bio, u.avatar_file, u.message_me,
                (SELECT COUNT(*) FROM follows WHERE followee_id = u.id),
                (SELECT COUNT(*) FROM follows WHERE follower_id = u.id),
                EXISTS (SELECT 1 FROM follows WHERE follower_id = $1::uuid AND followee_id = u.id),
                EXISTS (SELECT 1 FROM follows WHERE follower_id = u.id AND followee_id = $1::uuid),
                c.id::text, c.status, (c.requester_id = $1::uuid),
                EXISTS (SELECT 1 FROM blocks WHERE blocker_id = $1::uuid AND blocked_id = u.id)
         FROM users u
         LEFT JOIN connections c
           ON LEAST(c.requester_id, c.addressee_id) = LEAST(u.id, $1::uuid)
          AND GREATEST(c.requester_id, c.addressee_id) = GREATEST(u.id, $1::uuid)
         WHERE u.id = $2::uuid",
    )
    .bind(&user.user_id)
    .bind(&id)
    .fetch_one(&state.db)
    .await?;

    let (kind, display_name, username, bio, avatar_file, message_me, followers, following, i_follow, follows_me, connection_id, status, i_requested, blocked_by_me) = row;
    let (relation, action) =
        relation_and_action(&my_kind, &kind, &message_me, status.as_deref(), i_requested);

    Ok(Json(ProfileOut {
        is_me: id == user.user_id,
        id,
        display_name,
        username,
        bio,
        avatar_url: avatar_url(avatar_file),
        kind,
        posts_count: 0, // posts arrive in Part 11
        followers_count: followers,
        following_count: following,
        i_follow,
        follows_me,
        relation,
        action,
        connection_id,
        blocked_by_me,
    }))
}

// ---------- Follow / unfollow ----------

// POST /api/users/:id/follow
pub async fn follow(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, AppError> {
    let id = clean_id(&id)?;
    if id == user.user_id {
        return Err(AppError::InvalidInput("You can't follow yourself."));
    }
    let (_, profile_done) = my_account(&state.db, &user.user_id).await?;
    if !profile_done {
        return Err(AppError::InvalidInput("Finish setting up your profile first."));
    }
    if !visible(&state.db, &user.user_id, &id).await? {
        return Err(AppError::NotFound("Profile not found."));
    }

    if is_blocked(&state.db, &user.user_id, &id).await? {
        return Err(AppError::InvalidInput("You can't follow this person."));
    }

    // Following twice does nothing (the primary key blocks duplicates).
    sqlx::query(
        "INSERT INTO follows (follower_id, followee_id) VALUES ($1::uuid, $2::uuid)
         ON CONFLICT DO NOTHING",
    )
    .bind(&user.user_id)
    .bind(&id)
    .execute(&state.db)
    .await?;
    Ok(Json(json!({ "following": true })))
}

// DELETE /api/users/:id/follow
pub async fn unfollow(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, AppError> {
    let id = clean_id(&id)?;
    sqlx::query("DELETE FROM follows WHERE follower_id = $1::uuid AND followee_id = $2::uuid")
        .bind(&user.user_id)
        .bind(&id)
        .execute(&state.db)
        .await?;
    Ok(Json(json!({ "following": false })))
}

// ---------- Followers / following lists ----------

#[derive(Serialize)]
pub struct FollowEntry {
    id: String,
    display_name: Option<String>,
    username: Option<String>,
    avatar_url: Option<String>,
    i_follow: bool,
    is_me: bool,
}

type FollowRow = (String, Option<String>, Option<String>, Option<String>, bool);

async fn list(
    db: &PgPool,
    viewer: &str,
    raw_id: &str,
    followers: bool,
) -> Result<Json<Vec<FollowEntry>>, AppError> {
    let id = clean_id(raw_id)?;
    if !visible(db, viewer, &id).await? {
        return Err(AppError::NotFound("Profile not found."));
    }

    // followers: rows where this person is followed, we show the follower.
    // following: rows where this person is the follower, we show who they follow.
    let (show_col, match_col) = if followers {
        ("follower_id", "followee_id")
    } else {
        ("followee_id", "follower_id")
    };

    // Hidden accounts don't leak into other people's lists (same rule as search).
    let sql = format!(
        "SELECT u.id::text, u.display_name, u.username, u.avatar_file,
                EXISTS (SELECT 1 FROM follows f2
                        WHERE f2.follower_id = $1::uuid AND f2.followee_id = u.id)
         FROM follows f
         JOIN users u ON u.id = f.{show_col}
         WHERE f.{match_col} = $2::uuid AND u.display_name IS NOT NULL
           AND (u.find_me = 'everyone' OR u.id = $1::uuid
                OR EXISTS (SELECT 1 FROM follows f3
                           WHERE f3.follower_id = $1::uuid AND f3.followee_id = u.id))
         ORDER BY f.created_at DESC
         LIMIT 100"
    );
    let rows: Vec<FollowRow> = sqlx::query_as(&sql)
        .bind(viewer)
        .bind(&id)
        .fetch_all(db)
        .await?;

    Ok(Json(
        rows.into_iter()
            .map(|(uid, display_name, username, avatar_file, i_follow)| FollowEntry {
                is_me: uid == viewer,
                id: uid,
                display_name,
                username,
                avatar_url: avatar_url(avatar_file),
                i_follow,
            })
            .collect(),
    ))
}

// GET /api/users/:id/followers
pub async fn followers(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<Vec<FollowEntry>>, AppError> {
    list(&state.db, &user.user_id, &id, true).await
}

// GET /api/users/:id/following
pub async fn following(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<Vec<FollowEntry>>, AppError> {
    list(&state.db, &user.user_id, &id, false).await
}
