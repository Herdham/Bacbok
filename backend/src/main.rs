mod auth;
mod calls;
mod chat;
mod connections;
mod conversations;
mod delivery;
mod discover;
mod error;
mod group_members;
mod groups;
mod messages;
mod profile;
mod realtime;
mod safety;
mod session;
mod settings;
mod social;
mod validate;

use axum::{
    extract::DefaultBodyLimit,
    http::HeaderValue,
    routing::{delete, get, post, put},
    Json, Router,
};
use serde::Serialize;
use sqlx::{postgres::PgPoolOptions, PgPool};
use std::net::SocketAddr;
use tower_http::{
    cors::{Any, CorsLayer},
    services::{ServeDir, ServeFile},
    trace::TraceLayer,
};

// Shared data every handler can reach (database pool + settings).
#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub otp_secret: String,
    pub dev_mode: bool,
    pub upload_dir: String,
    pub hub: realtime::Hub, // who is connected live right now
}

#[derive(Serialize)]
struct Health {
    status: &'static str,
    service: &'static str,
    version: &'static str,
}

async fn health() -> Json<Health> {
    Json(Health {
        status: "ok",
        service: "usmo-api",
        version: env!("CARGO_PKG_VERSION"),
    })
}

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "usmo_api=debug,tower_http=debug".into()),
        )
        .init();

    // Settings from .env
    let database_url = std::env::var("DATABASE_URL").expect("DATABASE_URL must be set in .env");
    let otp_secret = std::env::var("OTP_SECRET").expect("OTP_SECRET must be set in .env");
    assert!(otp_secret.len() >= 16, "OTP_SECRET must be at least 16 characters");
    let dev_mode = std::env::var("APP_ENV").map(|v| v == "dev").unwrap_or(false);

    // Connect to PostgreSQL, then create/update tables from the files in /migrations.
    let db = PgPoolOptions::new()
        .max_connections(5)
        .connect(&database_url)
        .await
        .expect("could not connect to PostgreSQL (is it running?)");
    sqlx::migrate!("./migrations")
        .run(&db)
        .await
        .expect("database migration failed");

    // Folder for profile photos (and later chat media).
    let upload_dir = std::env::var("UPLOAD_DIR").unwrap_or_else(|_| "uploads".to_string());
    std::fs::create_dir_all(format!("{upload_dir}/avatars")).expect("could not create the uploads folder");
    std::fs::create_dir_all(format!("{upload_dir}/voice")).expect("could not create the voice folder");

    let state = AppState { db, otp_secret, dev_mode, upload_dir: upload_dir.clone(), hub: realtime::Hub::default() };

    let origin = std::env::var("FRONTEND_ORIGIN")
        .unwrap_or_else(|_| "http://localhost:5173".to_string());
    let cors = CorsLayer::new()
        .allow_origin(origin.parse::<HeaderValue>().expect("invalid FRONTEND_ORIGIN"))
        .allow_methods(Any)
        .allow_headers(Any);

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/auth/request-code", post(auth::request_code))
        .route("/api/auth/verify-code", post(auth::verify_code))
        .route("/api/me", get(profile::get_me))
        .route("/api/me/profile", put(profile::update_profile))
        .route("/api/me/privacy", get(settings::get_privacy).put(settings::update_privacy))
        .route("/api/me/sessions", get(settings::list_sessions))
        .route("/api/me/sessions/:id", delete(settings::revoke_session))
        .route("/api/auth/logout", post(settings::logout))
        .route("/api/auth/logout-others", post(settings::logout_others))
        .route("/api/discover/search", get(discover::search))
        .route("/api/contacts", get(discover::list_contacts))
        .route("/api/contacts/sync", post(discover::sync_contacts))
        .route("/api/connections", get(connections::list))
        .route("/api/connection-requests", post(connections::send_request))
        .route("/api/connection-requests/:id/accept", post(connections::accept_request))
        .route("/api/connection-requests/:id", delete(connections::delete_request))
        .route("/api/me/avatar", put(profile::upload_avatar).delete(profile::delete_avatar))
        .route("/api/users/:id", get(social::get_profile))
        .route("/api/users/:id/follow", post(social::follow).delete(social::unfollow))
        .route("/api/users/:id/followers", get(social::followers))
        .route("/api/users/:id/following", get(social::following))
        .route("/api/ws", get(realtime::ws_handler))
        .route("/api/conversations", get(conversations::list_conversations))
        .route("/api/direct-chats", post(conversations::open_direct))
        .route("/api/conversations/:id/messages", get(conversations::history).post(messages::send_message))
        .route("/api/conversations/:id/read", post(messages::mark_read))
        // Voice notes are bigger than the default 2 MB limit.
        .route("/api/conversations/:id/voice", post(messages::send_voice).layer(DefaultBodyLimit::max(6 * 1024 * 1024)))
        .route("/api/group-candidates", get(groups::candidates))
        .route("/api/groups", post(groups::create_group))
        .route("/api/groups/:id", get(groups::group_info).put(group_members::rename))
        .route("/api/groups/:id/members", post(group_members::add_members))
        .route("/api/groups/:id/members/:uid", put(group_members::set_role).delete(group_members::remove_member))
        .route("/api/groups/:id/leave", post(group_members::leave))
        .route("/api/users/:id/block", post(safety::block_user).delete(safety::unblock_user))
        .route("/api/blocks", get(safety::list_blocks))
        .route("/api/reports", post(safety::report))
        .route("/api/calls", get(calls::list_calls))
        .route("/api/ice-servers", get(calls::ice_servers))
        .route("/api/messages/:id", delete(messages::delete_message))
        .with_state(state)
        // Serves the saved photos at /api/uploads/avatars/<file>
        .nest_service("/api/uploads", ServeDir::new(&upload_dir))
        .layer(cors)
        .layer(TraceLayer::new_for_http());

    // In production this same server also serves the website (the built React files),
    // so the site and the API share one address: no CORS problems, and WebSockets just work.
    let app = match std::env::var("STATIC_DIR") {
        Ok(dir) => {
            let index = format!("{dir}/index.html");
            app.fallback_service(ServeDir::new(dir).fallback(ServeFile::new(index)))
        }
        Err(_) => app,
    };

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));

    tracing::info!("Bacbok API listening on http://{} (dev_mode={})", addr, dev_mode);
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    // "connect_info" lets handlers see the caller's IP address (used for rate limits).
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
    .unwrap();
}
