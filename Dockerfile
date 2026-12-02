# Builds the whole app (website + server) into ONE small image that Render runs.

# ---- 1. Build the website (React) ----
FROM node:20-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci || npm install
COPY frontend/ ./
RUN npm run build

# ---- 2. Build the server (Rust) ----
FROM rust:1-slim AS api
WORKDIR /api
COPY backend/ ./
# The program is named after "name" in Cargo.toml; we copy it to a fixed name.
RUN cargo build --release \
 && cp "target/release/$(sed -n 's/^name = "\(.*\)"/\1/p' Cargo.toml | head -n 1)" /server

# ---- 3. The small image that actually runs ----
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=api /server /app/server
COPY --from=web /web/dist /app/dist
ENV STATIC_DIR=/app/dist
ENV TRUST_PROXY=true
CMD ["/app/server"]
