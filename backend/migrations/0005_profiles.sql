-- PROFILES: a short bio and a profile photo.
-- We store only the photo's FILE NAME; the file itself lives in the uploads/ folder.
ALTER TABLE users
    ADD COLUMN bio         TEXT,
    ADD COLUMN avatar_file TEXT;

-- FOLLOWS: one-way and public. "follower" follows "followee".
-- (Different from a connection, which is two-way and allows chatting.)
CREATE TABLE follows (
    follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (follower_id, followee_id),
    CHECK (follower_id <> followee_id)
);

-- Makes "who follows this person?" fast.
CREATE INDEX follows_by_followee ON follows (followee_id, created_at DESC);
