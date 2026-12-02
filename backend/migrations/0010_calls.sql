-- CALLS: one row per call attempt (voice or video). Used for the Calls tab history,
-- and to know who is busy.
--   ringing   -> phone is ringing
--   answered  -> the call is in progress
--   ended     -> finished after being answered (duration = ended_at - answered_at)
--   missed    -> nobody picked up / they were offline
--   declined  -> the other person said no
--   cancelled -> the caller hung up before it was answered
CREATE TABLE calls (
    id          UUID PRIMARY KEY,
    caller_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    callee_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    video       BOOLEAN NOT NULL DEFAULT false,
    status      TEXT NOT NULL DEFAULT 'ringing'
                CHECK (status IN ('ringing', 'answered', 'ended', 'missed', 'declined', 'cancelled')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    answered_at TIMESTAMPTZ,
    ended_at    TIMESTAMPTZ,
    CHECK (caller_id <> callee_id)
);
CREATE INDEX calls_by_caller ON calls (caller_id, created_at DESC);
CREATE INDEX calls_by_callee ON calls (callee_id, created_at DESC);
