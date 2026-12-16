-- Imago-owned schema only. Never run this migration against InRealm.
CREATE TABLE IF NOT EXISTS imago_users (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    account_role TEXT NOT NULL DEFAULT 'player'
        CHECK (account_role IN ('admin', 'creator', 'player')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS imago_creator_entitlements (
    user_id UUID PRIMARY KEY REFERENCES imago_users(id) ON DELETE CASCADE,
    trial_started_at TIMESTAMPTZ,
    trial_ends_at TIMESTAMPTZ,
    paid_until TIMESTAMPTZ,
    payment_provider TEXT,
    provider_customer_id TEXT,
    provider_subscription_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (trial_ends_at IS NULL OR trial_started_at IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS imago_projects (
    id UUID PRIMARY KEY,
    owner_user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'published', 'suspended', 'deletion_pending')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS imago_projects_owner_idx ON imago_projects(owner_user_id);

CREATE TABLE IF NOT EXISTS imago_assets (
    id UUID PRIMARY KEY,
    project_id UUID NOT NULL REFERENCES imago_projects(id) ON DELETE CASCADE,
    storage_key TEXT NOT NULL UNIQUE,
    content_type TEXT NOT NULL,
    byte_size BIGINT NOT NULL CHECK (byte_size >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS imago_cleanup_jobs (
    id UUID PRIMARY KEY,
    owner_user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'running', 'completed', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0,
    available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS imago_cleanup_jobs_pending_idx
    ON imago_cleanup_jobs(available_at) WHERE status IN ('pending', 'failed');
