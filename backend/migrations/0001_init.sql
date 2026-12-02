-- USERS: one row per account. "kind" is the network the account belongs to:
--   'phone' -> found through saved contacts (WhatsApp style)
--   'email' -> found through username / exact email
CREATE TABLE users (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind         TEXT NOT NULL CHECK (kind IN ('phone', 'email')),
    phone        TEXT UNIQUE,   -- always E.164, e.g. +2348012345678
    email        TEXT UNIQUE,   -- always lowercase
    display_name TEXT,          -- filled in Part 4 (profile setup)
    username     TEXT UNIQUE,   -- filled in Part 4
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (
        (kind = 'phone' AND phone IS NOT NULL) OR
        (kind = 'email' AND email IS NOT NULL)
    )
);

-- OTP_CODES: every code we ever sent. We store a HASH, never the code itself.
CREATE TABLE otp_codes (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel     TEXT NOT NULL CHECK (channel IN ('phone', 'email')),
    identifier  TEXT NOT NULL,                -- the normalized phone or email
    code_hash   TEXT NOT NULL,
    ip          TEXT NOT NULL,                -- who asked, for rate limiting
    attempts    INT  NOT NULL DEFAULT 0,      -- wrong guesses so far
    expires_at  TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,                  -- set once used (or replaced)
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX otp_by_identifier ON otp_codes (channel, identifier, created_at DESC);
CREATE INDEX otp_by_ip         ON otp_codes (ip, created_at DESC);
