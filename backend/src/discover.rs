use axum::{
    extract::{Query, State},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::PgPool;

use crate::{
    error::AppError,
    session::AuthUser,
    validate::{normalize, Channel},
    AppState,
};

// One person as the app sees them. Notice: NO phone number and NO email,
// strangers never get those, only the public profile.
#[derive(Serialize)]
pub struct PersonOut {
    id: String,
    display_name: Option<String>,
    username: Option<String>,
    avatar_url: Option<String>,
    kind: String,
    // Where we stand with them: none | pending_sent | pending_received | connected
    relation: &'static str,
    // What the app should offer: message | request | pending | accept
    action: &'static str,
    connection_id: Option<String>,
}

// id, display_name, username, avatar file, kind, message_me, connection id, connection status, "did I ask?"
pub type PersonRow = (
    String,
    Option<String>,
    Option<String>,
    Option<String>,
    String,
    String,
    Option<String>,
    Option<String>,
    Option<bool>,
);

// The ONE query shape used everywhere people are listed. Callers add extra "AND ..." filters.
// It already enforces the privacy rule: people set to "Nobody can find me" never appear,
// and neither do accounts that haven't finished profile setup.
pub const PERSON_SELECT: &str = "SELECT u.id::text, u.display_name, u.username, u.avatar_file, u.kind, u.message_me,
        c.id::text, c.status, (c.requester_id = $1::uuid)
    FROM users u
    LEFT JOIN connections c
      ON LEAST(c.requester_id, c.addressee_id) = LEAST(u.id, $1::uuid)
     AND GREATEST(c.requester_id, c.addressee_id) = GREATEST(u.id, $1::uuid)
    WHERE u.id <> $1::uuid AND u.find_me = 'everyone' AND u.display_name IS NOT NULL";

// THE RULES, in one place (Part 7 will reuse this for starting chats):
//   already connected              -> can message
//   same network + they allow it   -> can message straight away
//   otherwise (other network, or they only accept connections) -> must send a request
pub fn relation_and_action(
    my_kind: &str,
    their_kind: &str,
    message_me: &str,
    status: Option<&str>,
    i_requested: Option<bool>,
) -> (&'static str, &'static str) {
    let relation = match (status, i_requested) {
        (Some("accepted"), _) => "connected",
        (Some("pending"), Some(true)) => "pending_sent",
        (Some("pending"), _) => "pending_received",
        _ => "none",
    };
    let action = match relation {
        "connected" => "message",
        "pending_sent" => "pending",
        "pending_received" => "accept",
        _ => {
            if their_kind == my_kind && message_me == "everyone" {
                "message"
            } else {
                "request"
            }
        }
    };
    (relation, action)
}

pub fn to_person(my_kind: &str, row: PersonRow) -> PersonOut {
    let (id, display_name, username, avatar_file, kind, message_me, connection_id, status, i_requested) = row;
    let (relation, action) =
        relation_and_action(my_kind, &kind, &message_me, status.as_deref(), i_requested);
    PersonOut {
        id,
        display_name,
        username,
        avatar_url: crate::profile::avatar_url(avatar_file),
        kind,
        relation,
        action,
        connection_id,
    }
}

// (network, has finished profile setup) of the person making the request.
pub async fn my_account(db: &PgPool, user_id: &str) -> Result<(String, bool), AppError> {
    let row: (String, bool) =
        sqlx::query_as("SELECT kind, display_name IS NOT NULL FROM users WHERE id = $1::uuid")
            .bind(user_id)
            .fetch_one(db)
            .await?;
    Ok(row)
}

// Stops people from probing thousands of numbers/usernames to see who is registered.
async fn check_rate(db: &PgPool, user_id: &str, kind: &str, max: i64) -> Result<(), AppError> {
    let used: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM discovery_log
         WHERE user_id = $1::uuid AND kind = $2 AND created_at > now() - interval '1 hour'",
    )
    .bind(user_id)
    .bind(kind)
    .fetch_one(db)
    .await?;
    if used >= max {
        return Err(AppError::RateLimited("Too many lookups. Please try again later."));
    }
    sqlx::query("INSERT INTO discovery_log (user_id, kind) VALUES ($1::uuid, $2)")
        .bind(user_id)
        .bind(kind)
        .execute(db)
        .await?;
    Ok(())
}

// ---------- GET /api/discover/search ----------
// Exact matches only (never "starts with"), so nobody can browse the user list.
//   ?username=musa   -> works for everyone, any network (the cross-network bridge)
//   ?email=a@b.com   -> email accounts finding email accounts
//   ?phone=+234...   -> phone accounts finding phone accounts

#[derive(Deserialize)]
pub struct SearchParams {
    username: Option<String>,
    email: Option<String>,
    phone: Option<String>,
}

pub async fn search(
    State(state): State<AppState>,
    user: AuthUser,
    Query(p): Query<SearchParams>,
) -> Result<Json<Vec<PersonOut>>, AppError> {
    let (my_kind, _) = my_account(&state.db, &user.user_id).await?;
    check_rate(&state.db, &user.user_id, "search", 60).await?;

    let (filter, value) = if let Some(u) = p.username {
        let u = u.trim().trim_start_matches('@').to_lowercase();
        if u.is_empty() {
            return Ok(Json(vec![]));
        }
        ("AND u.username = $2", u)
    } else if let Some(e) = p.email {
        if my_kind != "email" {
            return Err(AppError::Forbidden("Email search is only for email accounts."));
        }
        let e = normalize(Channel::Email, &e)
            .ok_or(AppError::InvalidInput("Enter a valid email address."))?;
        ("AND u.kind = 'email' AND u.email = $2", e)
    } else if let Some(ph) = p.phone {
        if my_kind != "phone" {
            return Err(AppError::Forbidden("Phone search is only for phone accounts."));
        }
        let ph = normalize(Channel::Phone, &ph)
            .ok_or(AppError::InvalidInput("Enter a valid phone number with country code."))?;
        ("AND u.kind = 'phone' AND u.phone = $2", ph)
    } else {
        return Err(AppError::InvalidInput("Nothing to search for."));
    };

    let rows: Vec<PersonRow> = sqlx::query_as(&format!("{PERSON_SELECT} {filter}"))
        .bind(&user.user_id)
        .bind(&value)
        .fetch_all(&state.db)
        .await?;

    Ok(Json(rows.into_iter().map(|r| to_person(&my_kind, r)).collect()))
}

// ---------- Contacts (phone network only) ----------

async fn fetch_contacts(
    db: &PgPool,
    user_id: &str,
    my_kind: &str,
) -> Result<Vec<PersonOut>, AppError> {
    let rows: Vec<PersonRow> = sqlx::query_as(&format!(
        "{PERSON_SELECT}
         AND u.id IN (SELECT contact_id FROM contacts WHERE owner_id = $1::uuid)
         ORDER BY lower(u.display_name)"
    ))
    .bind(user_id)
    .fetch_all(db)
    .await?;
    Ok(rows.into_iter().map(|r| to_person(my_kind, r)).collect())
}

// GET /api/contacts : my saved matches.
pub async fn list_contacts(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Vec<PersonOut>>, AppError> {
    let (my_kind, _) = my_account(&state.db, &user.user_id).await?;
    Ok(Json(fetch_contacts(&state.db, &user.user_id, &my_kind).await?))
}

#[derive(Deserialize)]
pub struct SyncBody {
    numbers: Vec<String>,
}

// POST /api/contacts/sync : the app sends numbers from the phone's address book.
// We keep ONLY the ones that belong to registered phone accounts that allow being found.
pub async fn sync_contacts(
    State(state): State<AppState>,
    user: AuthUser,
    Json(body): Json<SyncBody>,
) -> Result<Json<Value>, AppError> {
    let (my_kind, _) = my_account(&state.db, &user.user_id).await?;
    if my_kind != "phone" {
        return Err(AppError::Forbidden("Contact sync is only available for phone accounts."));
    }
    if body.numbers.len() > 1000 {
        return Err(AppError::InvalidInput("Send at most 1000 numbers at a time."));
    }
    check_rate(&state.db, &user.user_id, "sync", 10).await?;

    // Clean every number into +E164 form, drop the invalid ones and duplicates.
    let mut numbers: Vec<String> = body
        .numbers
        .iter()
        .filter_map(|n| normalize(Channel::Phone, n))
        .collect();
    numbers.sort();
    numbers.dedup();

    if !numbers.is_empty() {
        sqlx::query(
            "INSERT INTO contacts (owner_id, contact_id)
             SELECT $1::uuid, u.id FROM users u
             WHERE u.kind = 'phone' AND u.phone = ANY($2)
               AND u.id <> $1::uuid AND u.find_me = 'everyone' AND u.display_name IS NOT NULL
             ON CONFLICT DO NOTHING",
        )
        .bind(&user.user_id)
        .bind(&numbers)
        .execute(&state.db)
        .await?;
    }

    let contacts = fetch_contacts(&state.db, &user.user_id, &my_kind).await?;
    Ok(Json(json!({ "contacts": contacts })))
}
