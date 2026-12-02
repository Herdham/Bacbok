-- CONVERSATIONS: built for 1:1 chats now, and for groups in Part 9.
-- direct_key makes sure two people only ever get ONE chat between them
-- (it is the two user ids sorted and joined, so A+B and B+A give the same key).
CREATE TABLE conversations (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind       TEXT NOT NULL CHECK (kind IN ('direct', 'group')),
    direct_key TEXT UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (kind = 'group' OR direct_key IS NOT NULL)
);

-- MEMBERS: who is in each conversation, and how far each person has READ.
-- last_read_id is a message id: everything above it (from others) is "unread".
CREATE TABLE conversation_members (
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    last_read_id    BIGINT NOT NULL DEFAULT 0,
    joined_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX members_by_user ON conversation_members (user_id);

-- MESSAGES: the id counts up forever, so it doubles as the ordering and the "read up to" marker.
-- client_id is made by the app for each send, so a retried send can never create a duplicate.
CREATE TABLE messages (
    id              BIGSERIAL PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body            TEXT NOT NULL,
    client_id       TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX messages_by_conversation ON messages (conversation_id, id DESC);
CREATE INDEX messages_by_sender_time  ON messages (sender_id, created_at DESC);
CREATE UNIQUE INDEX messages_client_dedupe
    ON messages (sender_id, client_id) WHERE client_id IS NOT NULL;
    