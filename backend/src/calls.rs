use std::time::Duration;

use axum::{extract::State, Json};
use serde_json::{json, Value};
use sqlx::PgPool;

use crate::{
    chat::can_message, discover::my_account, error::AppError, profile::avatar_url,
    session::AuthUser, settings::looks_like_uuid, AppState,
};

// HOW A CALL WORKS (the server is only the "switchboard"; sound and video go phone to phone):
//   1. Caller sends  call_invite  (with the technical offer for the connection)
//   2. Server rings the callee ->  call_incoming ; tells the caller ->  call_ringing
//   3. Callee taps Accept: sends  call_accept (the answer) ->  caller gets call_accepted
//   4. Both sides trade  call_ice  messages (network addresses) until they connect
//   5. Either side hangs up: call_end ->  the other gets call_ended

fn tell(state: &AppState, user: &str, event: Value) {
    state.hub.send_to(user, &event.to_string());
}

fn ended(call_id: &str, reason: &str) -> Value {
    json!({ "type": "call_ended", "call_id": call_id, "reason": reason })
}

// Called by the WebSocket code for every message whose type starts with "call_".
pub async fn handle(state: &AppState, me: &str, v: &Value) {
    match v["type"].as_str() {
        Some("call_invite") => invite(state, me, v).await,
        Some("call_accept") => accept(state, me, v).await,
        Some("call_decline") => decline(state, me, v).await,
        Some("call_end") => end(state, me, v).await,
        Some("call_ice") => ice(state, me, v).await,
        _ => {}
    }
}

// Is this person already on a call (or being rung)? The 4-hour limit ignores stale rows.
async fn in_call(db: &PgPool, user: &str) -> bool {
    sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS (SELECT 1 FROM calls
                        WHERE status IN ('ringing', 'answered')
                          AND created_at > now() - interval '4 hours'
                          AND (caller_id = $1::uuid OR callee_id = $1::uuid))",
    )
    .bind(user)
    .fetch_one(db)
    .await
    .unwrap_or(false)
}

// Saves the call. missed = true records it as already over (the callee was offline).
async fn insert_call(db: &PgPool, id: &str, caller: &str, callee: &str, video: bool, missed: bool) -> bool {
    let sql = if missed {
        "INSERT INTO calls (id, caller_id, callee_id, video, status, ended_at)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 'missed', now()) ON CONFLICT DO NOTHING"
    } else {
        "INSERT INTO calls (id, caller_id, callee_id, video) VALUES ($1::uuid, $2::uuid, $3::uuid, $4)
         ON CONFLICT DO NOTHING"
    };
    sqlx::query(sql)
        .bind(id)
        .bind(caller)
        .bind(callee)
        .bind(video)
        .execute(db)
        .await
        .map(|r| r.rows_affected() > 0)
        .unwrap_or(false)
}

async fn invite(state: &AppState, me: &str, v: &Value) {
    let (Some(call_id), Some(to), Some(sdp)) =
        (v["call_id"].as_str(), v["to"].as_str(), v["sdp"].as_str())
    else {
        return;
    };
    if !looks_like_uuid(call_id) || !looks_like_uuid(to) || sdp.len() > 20_000 {
        return;
    }
    let (call_id, to) = (call_id.to_lowercase(), to.to_lowercase());
    let video = v["video"].as_bool().unwrap_or(false);
    if to == me {
        return;
    }

    // 1. Am I allowed to call them? Same rule as messaging (this also covers blocks).
    let Ok((my_kind, profile_done)) = my_account(&state.db, me).await else {
        return;
    };
    let allowed = profile_done && can_message(&state.db, me, &my_kind, &to).await.unwrap_or(false);
    if !allowed {
        tell(state, me, ended(&call_id, "not_allowed"));
        return;
    }

    // 2. Not too many calls in a minute.
    let recent: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM calls WHERE caller_id = $1::uuid AND created_at > now() - interval '1 minute'",
    )
    .bind(me)
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);
    if recent >= 10 {
        tell(state, me, ended(&call_id, "too_many"));
        return;
    }

    // 3. Is either of us already on a call?
    if in_call(&state.db, me).await || in_call(&state.db, &to).await {
        tell(state, me, ended(&call_id, "busy"));
        return;
    }

    // 4. Offline: they can't be rung, but they will see a missed call.
    if !state.hub.is_online(&to) {
        insert_call(&state.db, &call_id, me, &to, video, true).await;
        tell(state, me, ended(&call_id, "unavailable"));
        return;
    }

    if !insert_call(&state.db, &call_id, me, &to, video, false).await {
        return;
    }

    let (name, avatar): (Option<String>, Option<String>) =
        sqlx::query_as("SELECT display_name, avatar_file FROM users WHERE id = $1::uuid")
            .bind(me)
            .fetch_one(&state.db)
            .await
            .unwrap_or((None, None));
    let incoming = json!({
        "type": "call_incoming", "call_id": call_id, "video": video, "sdp": sdp,
        "from": { "id": me, "display_name": name, "avatar_url": avatar_url(avatar) }
    });
    if state.hub.send_to(&to, &incoming.to_string()) == 0 {
        let _ = sqlx::query("UPDATE calls SET status = 'missed', ended_at = now() WHERE id = $1::uuid")
            .bind(&call_id)
            .execute(&state.db)
            .await;
        tell(state, me, ended(&call_id, "unavailable"));
        return;
    }
    tell(state, me, json!({ "type": "call_ringing", "call_id": call_id }));

    // Nobody answers within 45 seconds: it becomes a missed call.
    let st = state.clone();
    let id = call_id.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_secs(45)).await;
        ring_timeout(&st, &id).await;
    });
}

async fn ring_timeout(state: &AppState, call_id: &str) {
    let row: Option<(String, String)> = sqlx::query_as(
        "UPDATE calls SET status = 'missed', ended_at = now()
         WHERE id = $1::uuid AND status = 'ringing'
         RETURNING caller_id::text, callee_id::text",
    )
    .bind(call_id)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();
    if let Some((caller, callee)) = row {
        tell(state, &caller, ended(call_id, "no_answer"));
        tell(state, &callee, ended(call_id, "no_answer"));
    }
}

async fn accept(state: &AppState, me: &str, v: &Value) {
    let (Some(call_id), Some(sdp)) = (v["call_id"].as_str(), v["sdp"].as_str()) else {
        return;
    };
    if !looks_like_uuid(call_id) || sdp.len() > 20_000 {
        return;
    }
    let call_id = call_id.to_lowercase();
    let caller: Option<String> = sqlx::query_scalar(
        "UPDATE calls SET status = 'answered', answered_at = now()
         WHERE id = $1::uuid AND callee_id = $2::uuid AND status = 'ringing'
         RETURNING caller_id::text",
    )
    .bind(&call_id)
    .bind(me)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();
    let Some(caller) = caller else {
        return; // already over, or not my call
    };
    tell(state, &caller, json!({ "type": "call_accepted", "call_id": call_id, "sdp": sdp }));
    // My other devices stop ringing.
    tell(state, me, json!({ "type": "call_taken", "call_id": call_id }));
}

async fn decline(state: &AppState, me: &str, v: &Value) {
    let Some(call_id) = v["call_id"].as_str().filter(|c| looks_like_uuid(c)) else {
        return;
    };
    let call_id = call_id.to_lowercase();
    let caller: Option<String> = sqlx::query_scalar(
        "UPDATE calls SET status = 'declined', ended_at = now()
         WHERE id = $1::uuid AND callee_id = $2::uuid AND status = 'ringing'
         RETURNING caller_id::text",
    )
    .bind(&call_id)
    .bind(me)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();
    if let Some(caller) = caller {
        tell(state, &caller, ended(&call_id, "declined"));
        tell(state, me, json!({ "type": "call_taken", "call_id": call_id }));
    }
}

// Either person hangs up (or the caller cancels while it is still ringing).
async fn end(state: &AppState, me: &str, v: &Value) {
    let Some(call_id) = v["call_id"].as_str().filter(|c| looks_like_uuid(c)) else {
        return;
    };
    let call_id = call_id.to_lowercase();
    let row: Option<(String, String, String)> = sqlx::query_as(
        "SELECT caller_id::text, callee_id::text, status FROM calls
         WHERE id = $1::uuid AND (caller_id = $2::uuid OR callee_id = $2::uuid)
           AND status IN ('ringing', 'answered')",
    )
    .bind(&call_id)
    .bind(me)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();
    let Some((caller, callee, status)) = row else {
        return;
    };
    let new_status = if status == "answered" {
        "ended"
    } else if me == caller {
        "cancelled"
    } else {
        "declined"
    };
    let _ = sqlx::query(
        "UPDATE calls SET status = $2, ended_at = now()
         WHERE id = $1::uuid AND status IN ('ringing', 'answered')",
    )
    .bind(&call_id)
    .bind(new_status)
    .execute(&state.db)
    .await;

    let other = if me == caller { callee } else { caller };
    tell(state, &other, ended(&call_id, new_status));
    tell(state, me, json!({ "type": "call_taken", "call_id": call_id }));
}

// Network address candidates, passed straight to the other person.
async fn ice(state: &AppState, me: &str, v: &Value) {
    let Some(call_id) = v["call_id"].as_str().filter(|c| looks_like_uuid(c)) else {
        return;
    };
    let Some(candidate) = v.get("candidate") else {
        return;
    };
    if candidate.to_string().len() > 4000 {
        return;
    }
    let call_id = call_id.to_lowercase();
    let row: Option<(String, String)> = sqlx::query_as(
        "SELECT caller_id::text, callee_id::text FROM calls
         WHERE id = $1::uuid AND status IN ('ringing', 'answered')
           AND (caller_id = $2::uuid OR callee_id = $2::uuid)",
    )
    .bind(&call_id)
    .bind(me)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();
    let Some((caller, callee)) = row else {
        return;
    };
    let other = if me == caller { callee } else { caller };
    tell(state, &other, json!({ "type": "call_ice", "call_id": call_id, "candidate": candidate }));
}

// A person's last connection closed: any call they were in is over.
pub async fn drop_user(state: &AppState, me: &str) {
    let rows: Vec<(String, String, String)> = sqlx::query_as(
        "UPDATE calls
         SET status = CASE WHEN status = 'answered' THEN 'ended'
                           WHEN caller_id = $1::uuid THEN 'cancelled'
                           ELSE 'missed' END,
             ended_at = now()
         WHERE status IN ('ringing', 'answered') AND (caller_id = $1::uuid OR callee_id = $1::uuid)
         RETURNING id::text, caller_id::text, callee_id::text",
    )
    .bind(me)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();
    for (id, caller, callee) in rows {
        let other = if caller == me { callee } else { caller };
        tell(state, &other, ended(&id, "disconnected"));
    }
}

// ---------- GET /api/calls : history for the Calls tab ----------

type CallRow = (String, bool, String, bool, String, Option<String>, Option<String>, Option<String>, String, Option<i64>);

pub async fn list_calls(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Vec<Value>>, AppError> {
    let rows: Vec<CallRow> = sqlx::query_as(
        r#"SELECT c.id::text, c.video, c.status, (c.caller_id = $1::uuid),
                  u.id::text, u.display_name, u.username, u.avatar_file,
                  to_char(c.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
                  (EXTRACT(EPOCH FROM (c.ended_at - c.answered_at)))::bigint
           FROM calls c
           JOIN users u ON u.id = CASE WHEN c.caller_id = $1::uuid THEN c.callee_id ELSE c.caller_id END
           WHERE (c.caller_id = $1::uuid OR c.callee_id = $1::uuid) AND c.status <> 'ringing'
           ORDER BY c.created_at DESC LIMIT 50"#,
    )
    .bind(&user.user_id)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(
        rows.into_iter()
            .map(|(id, video, status, outgoing, uid, name, username, avatar, at, secs)| {
                json!({
                    "id": id, "video": video, "status": status, "outgoing": outgoing,
                    "user": { "id": uid, "display_name": name, "username": username, "avatar_url": avatar_url(avatar) },
                    "created_at": at, "duration_s": secs
                })
            })
            .collect(),
    ))
}

// ---------- GET /api/ice-servers : how phones find each other for a call ----------
// STUN helps phones learn their public address. TURN relays the call when a direct path
// is impossible (different mobile networks). TURN is configured at deploy time.
pub async fn ice_servers(_user: AuthUser) -> Json<Value> {
    let mut servers = vec![json!({ "urls": "stun:stun.l.google.com:19302" })];
    if let Ok(url) = std::env::var("TURN_URL") {
        let urls: Vec<&str> = url.split(',').map(str::trim).filter(|u| !u.is_empty()).collect();
        servers.push(json!({
            "urls": urls,
            "username": std::env::var("TURN_USERNAME").unwrap_or_default(),
            "credential": std::env::var("TURN_PASSWORD").unwrap_or_default(),
        }));
    }
    Json(json!({ "iceServers": servers }))
}
