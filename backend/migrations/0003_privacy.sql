-- PRIVACY: three settings per user (the "Choose your privacy settings" screen).
-- They are stored now; later parts enforce them:
--   find_me     -> Part 6 (contact matching and search)
--   message_me  -> Part 7 (starting chats)
--   see_posts   -> Part 10 (posts feed)
ALTER TABLE users
    ADD COLUMN find_me    TEXT NOT NULL DEFAULT 'everyone'
        CHECK (find_me IN ('everyone', 'nobody')),
    ADD COLUMN message_me TEXT NOT NULL DEFAULT 'everyone'
        CHECK (message_me IN ('everyone', 'connections')),
    ADD COLUMN see_posts  TEXT NOT NULL DEFAULT 'connections'
        CHECK (see_posts IN ('everyone', 'connections', 'nobody'));
        