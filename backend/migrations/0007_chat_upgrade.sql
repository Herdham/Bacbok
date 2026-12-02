-- DELIVERED: how far each person's device has RECEIVED messages (grey double tick).
-- READ (last_read_id, from before) gives the blue double tick.
ALTER TABLE conversation_members ADD COLUMN last_delivered_id BIGINT NOT NULL DEFAULT 0;

-- Everything sent before this upgrade counts as already delivered.
UPDATE conversation_members cm
SET last_delivered_id = (SELECT COALESCE(MAX(id), 0) FROM messages m WHERE m.conversation_id = cm.conversation_id);

-- MESSAGE TYPES: text or voice note, plus "reply to another message".
-- For a voice note, body is empty and media_file holds the audio file name.
ALTER TABLE messages
    ADD COLUMN kind        TEXT NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'voice')),
    ADD COLUMN media_file  TEXT,
    ADD COLUMN duration_ms INT,
    ADD COLUMN reply_to_id BIGINT REFERENCES messages(id) ON DELETE SET NULL;

-- PRESENCE: when someone was last online, and whether they share it.
ALTER TABLE users
    ADD COLUMN last_seen_at  TIMESTAMPTZ,
    ADD COLUMN show_presence TEXT NOT NULL DEFAULT 'everyone'
        CHECK (show_presence IN ('everyone', 'nobody'));
        