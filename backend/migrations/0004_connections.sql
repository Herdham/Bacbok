-- CONTACTS: which registered people matched my phone contacts.
-- We store only the MATCHES (user ids), never the raw numbers from the address book.
CREATE TABLE contacts (
    owner_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    contact_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, contact_id)
);

-- CONNECTIONS: permission to chat. One row per pair of people.
-- 'pending'  = a request was sent and not yet answered
-- 'accepted' = both sides agreed
-- (A declined or cancelled request simply deletes the row.)
CREATE TABLE connections (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    requester_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status       TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    responded_at TIMESTAMPTZ,
    CHECK (requester_id <> addressee_id)
);

-- Only ONE row per pair, no matter who asked first (A->B and B->A count as the same pair).
CREATE UNIQUE INDEX connections_pair
    ON connections (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE INDEX connections_by_requester ON connections (requester_id, created_at DESC);
CREATE INDEX connections_by_addressee ON connections (addressee_id);

-- DISCOVERY_LOG: every lookup, so we can limit how fast someone can probe
-- "is this number / username registered?".
CREATE TABLE discovery_log (
    id         BIGSERIAL PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL,                 -- 'search' or 'sync'
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX discovery_log_lookup ON discovery_log (user_id, kind, created_at DESC);
