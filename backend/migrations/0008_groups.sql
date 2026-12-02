-- GROUPS reuse the same tables as 1:1 chats: a conversation with kind = 'group'.
ALTER TABLE conversations
    ADD COLUMN name       TEXT,
    ADD COLUMN created_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE conversations
    ADD CONSTRAINT group_has_name CHECK (kind = 'direct' OR name IS NOT NULL);

-- ROLES: admins can rename, add and remove people. Everyone else is a member.
-- joined_msg_id: a new member only sees messages from the moment they joined.
ALTER TABLE conversation_members
    ADD COLUMN role          TEXT   NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    ADD COLUMN joined_msg_id BIGINT NOT NULL DEFAULT 0;

-- SYSTEM MESSAGES: "Musa added Aisha", "Aisha left", shown as a centred line.
ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_kind_check;
ALTER TABLE messages ADD CONSTRAINT messages_kind_check CHECK (kind IN ('text', 'voice', 'system'));
