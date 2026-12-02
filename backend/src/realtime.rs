use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        State,
    },
    response::Response,
};
use serde_json::json;
use tokio::sync::mpsc::{self, UnboundedSender};

use crate::{chat::other_members, session, settings::looks_like_uuid, AppState};

// ---------- The Hub: "who is connected right now?" ----------
// Maps a user id to ALL of their open sockets (phone + laptop + a second tab...).
// A user is "online" while they have at least one socket.
#[derive(Clone, Default)]
pub struct Hub {
    sockets: Arc<Mutex<HashMap<String, Vec<(u64, UnboundedSender<String>)>>>>,
    next_id: Arc<AtomicU64>,
}

impl Hub {
    // Returns (this socket's id, true if it is the user's FIRST socket = they just came online).
    pub fn add(&self, user_id: &str, tx: UnboundedSender<String>) -> (u64, bool) {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let mut map = self.sockets.lock().unwrap();
        let list = map.entry(user_id.to_string()).or_default();
        let first = list.is_empty();
        list.push((id, tx));
        (id, first)
    }

    // Returns true if the user now has NO sockets left = they just went offline.
    pub fn remove(&self, user_id: &str, conn_id: u64) -> bool {
        let mut map = self.sockets.lock().unwrap();
        if let Some(list) = map.get_mut(user_id) {
            list.retain(|(id, _)| *id != conn_id);
            if list.is_empty() {
                map.remove(user_id);
                return true;
            }
        }
        false
    }

    // Sends to every open socket of this user and says how many it reached.
    // 0 means they are offline: they load the message from the database later.
    pub fn send_to(&self, user_id: &str, text: &str) -> usize {
        let mut reached = 0;
        if let Some(list) = self.sockets.lock().unwrap().get(user_id) {
            for (_, tx) in list {
                if tx.send(text.to_string()).is_ok() {
                    reached += 1;
                }
            }
        }
        reached
    }

    pub fn is_online(&self, user_id: &str) -> bool {
        self.sockets.lock().unwrap().contains_key(user_id)
    }
}

// ---------- GET /api/ws : the WebSocket door ----------
pub async fn ws_handler(State(state): State<AppState>, ws: WebSocketUpgrade) -> Response {
    ws.on_upgrade(move |socket| handle_socket(state, socket))
}

// Browsers cannot attach an Authorization header to a WebSocket, and we don't want the
// token sitting in the URL (URLs end up in logs). So the app's FIRST message is the token.
async fn authenticate(state: &AppState, socket: &mut WebSocket) -> Option<String> {
    while let Some(Ok(msg)) = socket.recv().await {
        if let Message::Text(text) = msg {
            let v: serde_json::Value = serde_json::from_str(&text).ok()?;
            if v["type"] != "auth" {
                return None;
            }
            let token = v["token"].as_str()?;
            return session::user_id_for_token(&state.db, token).await.ok().flatten();
        }
    }
    None
}

async fn handle_socket(state: AppState, mut socket: WebSocket) {
    // You get 5 seconds to prove who you are, otherwise the door closes.
    let authed =
        tokio::time::timeout(Duration::from_secs(5), authenticate(&state, &mut socket)).await;
    let user_id = match authed {
        Ok(Some(id)) => id,
        _ => {
            let _ = socket.send(Message::Text(r#"{"type":"unauthorized"}"#.into())).await;
            return;
        }
    };

    // Everything the server wants to push to this socket goes through this channel.
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();
    let (conn_id, first_socket) = state.hub.add(&user_id, tx);
    let _ = socket.send(Message::Text(r#"{"type":"ready"}"#.into())).await;

    if first_socket {
        // They just came online: tell their chat partners (green dot), and mark everything
        // that arrived while they were away as DELIVERED (grey double tick for the senders).
        broadcast_presence(&state, &user_id, true).await;
        deliver_pending(&state, &user_id).await;
    }

    // One loop that does two jobs: listen to the app, and push events to the app.
    loop {
        tokio::select! {
            incoming = socket.recv() => match incoming {
                Some(Ok(Message::Text(text))) => handle_client_event(&state, &user_id, &text).await,
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                _ => {}
            },
            outgoing = rx.recv() => match outgoing {
                Some(text) => {
                    if socket.send(Message::Text(text)).await.is_err() {
                        break;
                    }
                }
                None => break,
            },
        }
    }

    if state.hub.remove(&user_id, conn_id) {
        // Their last socket closed: remember the time ("last seen") and tell their partners.
        let _ = sqlx::query("UPDATE users SET last_seen_at = now() WHERE id = $1::uuid")
            .bind(&user_id)
            .execute(&state.db)
            .await;
        broadcast_presence(&state, &user_id, false).await;
        // Any call they were in is over now.
        crate::calls::drop_user(&state, &user_id).await;
    }
}

// Tells everyone I chat with that I am online/offline (green or grey dot).
// If I chose "Nobody" under privacy, nothing is sent.
async fn broadcast_presence(state: &AppState, me: &str, online: bool) {
    let row: Option<(String, Option<String>)> = sqlx::query_as(
        r#"SELECT show_presence,
                  to_char(last_seen_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
           FROM users WHERE id = $1::uuid"#,
    )
    .bind(me)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();
    let Some((show, last_seen)) = row else {
        return;
    };
    if show != "everyone" {
        return;
    }

    let partners: Vec<String> = sqlx::query_scalar(
        "SELECT DISTINCT om.user_id::text
         FROM conversation_members me
         JOIN conversation_members om
           ON om.conversation_id = me.conversation_id AND om.user_id <> me.user_id
         WHERE me.user_id = $1::uuid
           AND NOT EXISTS (SELECT 1 FROM blocks b
                           WHERE (b.blocker_id = me.user_id AND b.blocked_id = om.user_id)
                              OR (b.blocker_id = om.user_id AND b.blocked_id = me.user_id))",
    )
    .bind(me)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let event =
        json!({ "type": "presence", "user_id": me, "online": online, "last_seen": last_seen })
            .to_string();
    for partner in partners {
        state.hub.send_to(&partner, &event);
    }
}

// Messages that arrived while I was offline are now "delivered" to me.
// Tell each sender who is online so their tick turns into a grey double tick.
async fn deliver_pending(state: &AppState, me: &str) {
    let moved: Vec<(String, i64)> = sqlx::query_as(
        "UPDATE conversation_members cm
         SET last_delivered_id = m.max_id
         FROM (SELECT conversation_id, MAX(id) AS max_id FROM messages
               WHERE conversation_id IN
                     (SELECT conversation_id FROM conversation_members WHERE user_id = $1::uuid)
               GROUP BY conversation_id) m
         WHERE cm.user_id = $1::uuid AND cm.conversation_id = m.conversation_id
           AND cm.last_delivered_id < m.max_id
         RETURNING cm.conversation_id::text, m.max_id",
    )
    .bind(me)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    for (conversation_id, up_to) in moved {
        let event = json!({
            "type": "delivered", "conversation_id": conversation_id, "user_id": me, "up_to": up_to
        })
        .to_string();
        for other in other_members(&state.db, &conversation_id, me).await.unwrap_or_default() {
            state.hub.send_to(&other, &event);
        }
    }
}

// What the app can tell us over the socket. Messages themselves are sent with a normal
// request (so you get a clear success or error); the socket carries small live signals.
async fn handle_client_event(state: &AppState, me: &str, text: &str) {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(text) else {
        return;
    };

    // "typing": pass it on to the other people in that conversation.
    if v["type"] == "typing" {
        let Some(cid) = v["conversation_id"].as_str() else {
            return;
        };
        if !looks_like_uuid(cid) {
            return;
        }
        let cid = cid.to_lowercase();
        // other_members is empty unless I really belong to this conversation.
        let others = other_members(&state.db, &cid, me).await.unwrap_or_default();
        let event = json!({ "type": "typing", "conversation_id": cid, "user_id": me }).to_string();
        for other in others {
            state.hub.send_to(&other, &event);
        }
    }
    // Voice and video calls: all the "call_..." messages are handled in calls.rs.
    if v["type"].as_str().is_some_and(|t| t.starts_with("call_")) {
        crate::calls::handle(state, me, &v).await;
    }
    // {"type":"ping"} needs no answer: it only keeps the connection from going idle.
}
