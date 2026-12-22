-- One-time password reset tokens. Only a SHA-256 hash of the email token is
-- stored; consuming a token revokes every existing session for that user.
CREATE TABLE IF NOT EXISTS imago_password_reset_tokens (
    token_hash BYTEA PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS imago_password_reset_tokens_user_idx
    ON imago_password_reset_tokens(user_id, created_at DESC);