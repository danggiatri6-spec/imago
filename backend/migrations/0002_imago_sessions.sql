-- Server-side sessions for the independent Imago identity system.
-- This migration belongs only to the Imago database.
CREATE TABLE IF NOT EXISTS imago_sessions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    token_hash BYTEA NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS imago_sessions_user_idx ON imago_sessions(user_id);
CREATE INDEX IF NOT EXISTS imago_sessions_expiry_idx ON imago_sessions(expires_at) WHERE revoked_at IS NULL;
