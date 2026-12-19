-- Persistent account-keyed throttling for public authentication endpoints.
-- Only SHA-256 keys are stored; raw email addresses are never written here.
CREATE TABLE IF NOT EXISTS imago_auth_rate_limits (
    action TEXT NOT NULL CHECK (action IN ('login', 'register')),
    key_hash BYTEA NOT NULL CHECK (octet_length(key_hash) = 32),
    window_started_at TIMESTAMPTZ NOT NULL,
    attempts INTEGER NOT NULL CHECK (attempts > 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (action, key_hash)
);
CREATE INDEX IF NOT EXISTS imago_auth_rate_limits_window_idx
    ON imago_auth_rate_limits(window_started_at);
