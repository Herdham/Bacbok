use axum::{body::Bytes, extract::State, Json};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::{error::AppError, session::AuthUser, AppState};

// The photo is stored as a file name; the app needs a URL it can put in an <img>.
// "/api/uploads/..." is served by the ServeDir route in main.rs.
pub fn avatar_url(file: Option<String>) -> Option<String> {
    file.map(|f| format!("/api/uploads/avatars/{f}"))
}

#[derive(Serialize)]
pub struct Me {
    id: String,
    kind: String,
    phone: Option<String>,
    email: Option<String>,
    display_name: Option<String>,
    username: Option<String>,
    bio: Option<String>,
    avatar_url: Option<String>,
}

type MeRow = (
    String,
    String,
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
);

impl From<MeRow> for Me {
    fn from(r: MeRow) -> Self {
        Me {
            id: r.0,
            kind: r.1,
            phone: r.2,
            email: r.3,
            display_name: r.4,
            username: r.5,
            bio: r.6,
            avatar_url: avatar_url(r.7),
        }
    }
}

// GET /api/me : "who am I?" The app calls this on launch to check the token still works.
pub async fn get_me(State(state): State<AppState>, user: AuthUser) -> Result<Json<Me>, AppError> {
    let row: MeRow = sqlx::query_as(
        "SELECT id::text, kind, phone, email, display_name, username, bio, avatar_file
         FROM users WHERE id = $1::uuid",
    )
    .bind(&user.user_id)
    .fetch_one(&state.db)
    .await?;
    Ok(Json(row.into()))
}

#[derive(Deserialize)]
pub struct ProfileBody {
    display_name: String,
    username: Option<String>,
    bio: Option<String>,
}

// PUT /api/me/profile : profile setup screen and "Edit profile".
pub async fn update_profile(
    State(state): State<AppState>,
    user: AuthUser,
    Json(body): Json<ProfileBody>,
) -> Result<Json<Me>, AppError> {
    let name = body.display_name.trim().to_string();
    if name.is_empty() || name.chars().count() > 50 {
        return Err(AppError::InvalidInput("Display name must be 1-50 characters."));
    }

    // Empty bio means "no bio".
    let bio = body
        .bio
        .as_deref()
        .map(str::trim)
        .filter(|b| !b.is_empty())
        .map(str::to_string);
    if bio.as_ref().is_some_and(|b| b.chars().count() > 160) {
        return Err(AppError::InvalidInput("Bio can be at most 160 characters."));
    }

    let kind: String = sqlx::query_scalar("SELECT kind FROM users WHERE id = $1::uuid")
        .bind(&user.user_id)
        .fetch_one(&state.db)
        .await?;

    // "@Jane_Doe " -> "jane_doe". Empty means "no username".
    let username = match body
        .username
        .as_deref()
        .map(|u| u.trim().trim_start_matches('@').to_lowercase())
    {
        Some(u) if !u.is_empty() => {
            if !valid_username(&u) {
                return Err(AppError::InvalidInput(
                    "Username: 3-20 characters, letters, numbers or underscores, starting with a letter.",
                ));
            }
            Some(u)
        }
        _ => None,
    };

    // Email accounts have no contact list, so the username is how people find them.
    if kind == "email" && username.is_none() {
        return Err(AppError::InvalidInput("Choose a username so people can find you."));
    }

    let result: Result<MeRow, sqlx::Error> = sqlx::query_as(
        "UPDATE users SET display_name = $2, username = $3, bio = $4 WHERE id = $1::uuid
         RETURNING id::text, kind, phone, email, display_name, username, bio, avatar_file",
    )
    .bind(&user.user_id)
    .bind(&name)
    .bind(&username)
    .bind(&bio)
    .fetch_one(&state.db)
    .await;

    match result {
        Ok(row) => Ok(Json(row.into())),
        // 23505 = PostgreSQL "unique violation": someone already owns this username.
        Err(sqlx::Error::Database(e)) if e.code().as_deref() == Some("23505") => {
            Err(AppError::Conflict("That username is already taken."))
        }
        Err(e) => Err(e.into()),
    }
}

fn valid_username(u: &str) -> bool {
    let len = u.chars().count();
    (3..=20).contains(&len)
        && u.chars().next().is_some_and(|c| c.is_ascii_lowercase())
        && u.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}

// ---------- Profile photo ----------

// What is this file REALLY? We look at its first bytes instead of trusting the name or
// the Content-Type the app claims. Only JPEG, PNG and WebP are accepted, which rules out
// SVG/HTML files pretending to be pictures.
fn image_ext(b: &[u8]) -> Option<&'static str> {
    if b.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpg")
    } else if b.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        Some("png")
    } else if b.len() > 12 && &b[0..4] == b"RIFF" && &b[8..12] == b"WEBP" {
        Some("webp")
    } else {
        None
    }
}

// A random file name, so nobody can guess other people's photo URLs and
// a new photo never clashes with the old one (no stale caches).
fn random_name() -> String {
    let mut bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

async fn remove_file(upload_dir: &str, file: Option<String>) {
    if let Some(f) = file {
        // File names are made by us, but never build a path from anything suspicious.
        if !f.contains('/') && !f.contains("..") {
            let _ = tokio::fs::remove_file(format!("{upload_dir}/avatars/{f}")).await;
        }
    }
}

// PUT /api/me/avatar : the body IS the image (the app shrinks it to 512x512 first).
pub async fn upload_avatar(
    State(state): State<AppState>,
    user: AuthUser,
    body: Bytes,
) -> Result<Json<Value>, AppError> {
    if body.len() > 1_000_000 {
        return Err(AppError::InvalidInput("Image is too large (max 1 MB)."));
    }
    let ext = image_ext(&body)
        .ok_or(AppError::InvalidInput("Please use a JPEG, PNG or WebP image."))?;

    let file = format!("{}.{ext}", random_name());
    let path = format!("{}/avatars/{file}", state.upload_dir);
    if let Err(e) = tokio::fs::write(&path, &body).await {
        tracing::error!("could not save avatar: {e}");
        return Err(AppError::Internal);
    }

    // Point the account at the new file, then delete the old one.
    let old: Option<String> = sqlx::query_scalar("SELECT avatar_file FROM users WHERE id = $1::uuid")
        .bind(&user.user_id)
        .fetch_one(&state.db)
        .await?;
    sqlx::query("UPDATE users SET avatar_file = $2 WHERE id = $1::uuid")
        .bind(&user.user_id)
        .bind(&file)
        .execute(&state.db)
        .await?;
    remove_file(&state.upload_dir, old).await;

    Ok(Json(json!({ "avatar_url": avatar_url(Some(file)) })))
}

// DELETE /api/me/avatar
pub async fn delete_avatar(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Value>, AppError> {
    let old: Option<String> = sqlx::query_scalar("SELECT avatar_file FROM users WHERE id = $1::uuid")
        .bind(&user.user_id)
        .fetch_one(&state.db)
        .await?;
    sqlx::query("UPDATE users SET avatar_file = NULL WHERE id = $1::uuid")
        .bind(&user.user_id)
        .execute(&state.db)
        .await?;
    remove_file(&state.upload_dir, old).await;
    Ok(Json(json!({ "ok": true })))
}
