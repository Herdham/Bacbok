use std::net::SocketAddr;

use axum::{
    extract::{ConnectInfo, State},
    http::{header::USER_AGENT, HeaderMap},
    Json,
};
use rand::Rng;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use subtle::ConstantTimeEq;

use crate::{
    delivery,
    error::AppError,
    session,
    validate::{normalize, Channel},
    AppState,
};

// Limits (the same numbers appear in the SQL below):
//   code lives 5 minutes | 1 new code per 60s | 5 codes/hour per phone-or-email
//   30 codes/hour per IP | 5 wrong guesses per code
const CODE_TTL_SECS: u32 = 300;
const RESEND_COOLDOWN_SECS: u32 = 60;
const MAX_CODES_PER_HOUR: i64 = 5;
const MAX_CODES_PER_IP_HOUR: i64 = 30;

// ---------- Step 1: POST /api/auth/request-code ----------

#[derive(Deserialize)]
pub struct RequestCodeBody {
    channel: Channel,
    identifier: String,
}

#[derive(Serialize)]
pub struct RequestCodeResponse {
    ok: bool,
    expires_in: u32,
    resend_in: u32,
}

pub async fn request_code(
    State(state): State<AppState>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(body): Json<RequestCodeBody>,
) -> Result<Json<RequestCodeResponse>, AppError> {
    let channel = body.channel;
    let identifier = normalize(channel, &body.identifier).ok_or(AppError::InvalidInput(
        match channel {
            Channel::Phone => "Enter a valid phone number with country code, e.g. +2348012345678.",
            Channel::Email => "Enter a valid email address.",
        },
    ))?;
    // Behind a hosting company's proxy every request seems to come from the proxy itself.
    // With TRUST_PROXY=true we read the real visitor address from X-Forwarded-For instead.
    let ip = client_ip(&headers, addr);

    // Rate limit 1: wait 60 seconds between codes for the same phone/email.
    let recent: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM otp_codes
         WHERE channel = $1 AND identifier = $2 AND created_at > now() - interval '60 seconds'",
    )
    .bind(channel.as_str())
    .bind(&identifier)
    .fetch_one(&state.db)
    .await?;
    if recent > 0 {
        return Err(AppError::RateLimited("Please wait a minute before requesting another code."));
    }

    // Rate limit 2: at most 5 codes per hour for the same phone/email.
    let hourly: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM otp_codes
         WHERE channel = $1 AND identifier = $2 AND created_at > now() - interval '1 hour'",
    )
    .bind(channel.as_str())
    .bind(&identifier)
    .fetch_one(&state.db)
    .await?;
    if hourly >= MAX_CODES_PER_HOUR {
        return Err(AppError::RateLimited("Too many codes requested. Try again in an hour."));
    }

    // Rate limit 3: at most 30 codes per hour from one IP (stops someone
    // spamming SMS to many different numbers).
    let by_ip: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM otp_codes
         WHERE ip = $1 AND created_at > now() - interval '1 hour'",
    )
    .bind(&ip)
    .fetch_one(&state.db)
    .await?;
    if by_ip >= MAX_CODES_PER_IP_HOUR {
        return Err(AppError::RateLimited("Too many requests. Try again later."));
    }

    // Make a random 6-digit code, e.g. "042917".
    let code = format!("{:06}", rand::thread_rng().gen_range(0..1_000_000u32));
    let code_hash = hash_code(&state.otp_secret, channel, &identifier, &code);

    // Any older unused code for this phone/email stops working.
    sqlx::query(
        "UPDATE otp_codes SET consumed_at = now()
         WHERE channel = $1 AND identifier = $2 AND consumed_at IS NULL",
    )
    .bind(channel.as_str())
    .bind(&identifier)
    .execute(&state.db)
    .await?;

    // Save the new code (hash only) with a 5-minute expiry.
    sqlx::query(
        "INSERT INTO otp_codes (channel, identifier, code_hash, ip, expires_at)
         VALUES ($1, $2, $3, $4, now() + interval '300 seconds')",
    )
    .bind(channel.as_str())
    .bind(&identifier)
    .bind(&code_hash)
    .bind(&ip)
    .execute(&state.db)
    .await?;

    // Send it. The plain code exists only here, in memory, and is never stored.
    if !delivery::send_code(state.dev_mode, channel, &identifier, &code).await {
        return Err(AppError::Internal);
    }

    Ok(Json(RequestCodeResponse {
        ok: true,
        expires_in: CODE_TTL_SECS,
        resend_in: RESEND_COOLDOWN_SECS,
    }))
}

// ---------- Step 2: POST /api/auth/verify-code ----------

#[derive(Deserialize)]
pub struct VerifyCodeBody {
    channel: Channel,
    identifier: String,
    code: String,
}

#[derive(Serialize)]
pub struct UserOut {
    id: String,
    kind: &'static str,
    display_name: Option<String>,
    username: Option<String>,
}

#[derive(Serialize)]
pub struct VerifyCodeResponse {
    verified: bool,
    is_new_user: bool, // true -> show profile setup; false -> go straight to chats
    token: String,     // the app stores this and sends it with every later request
    user: UserOut,
}

pub async fn verify_code(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<VerifyCodeBody>,
) -> Result<Json<VerifyCodeResponse>, AppError> {
    let channel = body.channel;
    let identifier = normalize(channel, &body.identifier)
        .ok_or(AppError::InvalidInput("Invalid phone number or email."))?;

    // A code is exactly 6 digits. Anything else can't be right, so skip the database.
    let code = body.code.trim();
    if code.len() != 6 || !code.chars().all(|c| c.is_ascii_digit()) {
        return Err(AppError::InvalidCode);
    }

    // Find the newest code that is still unused and not expired.
    let found: Option<(String, String)> = sqlx::query_as(
        "SELECT id::text, code_hash FROM otp_codes
         WHERE channel = $1 AND identifier = $2
           AND consumed_at IS NULL AND expires_at > now()
         ORDER BY created_at DESC LIMIT 1",
    )
    .bind(channel.as_str())
    .bind(&identifier)
    .fetch_optional(&state.db)
    .await?;
    let Some((otp_id, stored_hash)) = found else {
        return Err(AppError::InvalidCode);
    };

    // Count this guess BEFORE checking it, and refuse after 5 wrong ones.
    let counted: Option<i32> = sqlx::query_scalar(
        "UPDATE otp_codes SET attempts = attempts + 1
         WHERE id = $1::uuid AND attempts < 5 RETURNING attempts",
    )
    .bind(&otp_id)
    .fetch_optional(&state.db)
    .await?;
    if counted.is_none() {
        return Err(AppError::TooManyAttempts);
    }

    // Compare hashes in constant time (so response speed can't leak the code).
    let given_hash = hash_code(&state.otp_secret, channel, &identifier, code);
    let matches = bool::from(given_hash.as_bytes().ct_eq(stored_hash.as_bytes()));
    if !matches {
        return Err(AppError::InvalidCode);
    }

    // Burn the code so it can never be used twice.
    let burned = sqlx::query(
        "UPDATE otp_codes SET consumed_at = now() WHERE id = $1::uuid AND consumed_at IS NULL",
    )
    .bind(&otp_id)
    .execute(&state.db)
    .await?
    .rows_affected();
    if burned != 1 {
        return Err(AppError::InvalidCode);
    }

    // Proof of ownership done. Existing account -> log in. No account -> create one.
    let (user, is_new_user) = find_or_create_user(&state.db, channel, &identifier).await?;

    // Log this device in: create a session and hand back its token.
    let ua = headers
        .get(USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let device = session::describe_device(ua);
    let token = session::create_session(&state.db, &user.id, &device).await?;

    Ok(Json(VerifyCodeResponse {
        verified: true,
        is_new_user,
        token,
        user,
    }))
}

// ---------- helpers ----------

// Hash = SHA-256(secret + channel + identifier + code). The secret means a stolen
// database alone is not enough to work out codes.
fn hash_code(secret: &str, channel: Channel, identifier: &str, code: &str) -> String {
    let input = format!("{secret}:{}:{identifier}:{code}", channel.as_str());
    format!("{:x}", Sha256::digest(input.as_bytes()))
}

type UserRow = (String, Option<String>, Option<String>);

async fn find_or_create_user(
    db: &PgPool,
    channel: Channel,
    identifier: &str,
) -> Result<(UserOut, bool), sqlx::Error> {
    let (insert_sql, select_sql) = match channel {
        Channel::Phone => (
            "INSERT INTO users (kind, phone) VALUES ('phone', $1)
             ON CONFLICT (phone) DO NOTHING RETURNING id::text, display_name, username",
            "SELECT id::text, display_name, username FROM users WHERE phone = $1",
        ),
        Channel::Email => (
            "INSERT INTO users (kind, email) VALUES ('email', $1)
             ON CONFLICT (email) DO NOTHING RETURNING id::text, display_name, username",
            "SELECT id::text, display_name, username FROM users WHERE email = $1",
        ),
    };

    // If the insert returns a row, the account is brand new.
    // If the account already existed, the insert does nothing and we read it instead.
    let created: Option<UserRow> = sqlx::query_as(insert_sql)
        .bind(identifier)
        .fetch_optional(db)
        .await?;
    let (row, is_new) = match created {
        Some(row) => (row, true),
        None => (
            sqlx::query_as::<_, UserRow>(select_sql)
                .bind(identifier)
                .fetch_one(db)
                .await?,
            false,
        ),
    };

    Ok((
        UserOut {
            id: row.0,
            kind: channel.as_str(),
            display_name: row.1,
            username: row.2,
        },
        is_new,
    ))
}

fn client_ip(headers: &HeaderMap, addr: SocketAddr) -> String {
    if std::env::var("TRUST_PROXY").map(|v| v == "true").unwrap_or(false) {
        if let Some(first) = headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.split(',').next())
        {
            let ip = first.trim();
            if !ip.is_empty() && ip.len() <= 45 {
                return ip.to_string();
            }
        }
    }
    addr.ip().to_string()
}
