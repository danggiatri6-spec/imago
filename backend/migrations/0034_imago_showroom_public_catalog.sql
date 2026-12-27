-- Canonical Showroom schema for clean installs and upgrades.
-- The API also keeps an idempotent startup compatibility bootstrap; this
-- migration makes the same schema available to the standalone migrate runner.
CREATE TABLE IF NOT EXISTS imago_showroom_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    free_days INTEGER NOT NULL DEFAULT 14 CHECK (free_days >= 0 AND free_days <= 365),
    weekly_fee_l INTEGER NOT NULL DEFAULT 5 CHECK (weekly_fee_l >= 0 AND weekly_fee_l <= 100000),
    grace_days INTEGER NOT NULL DEFAULT 14 CHECK (grace_days >= 0 AND grace_days <= 365),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO imago_showroom_settings (id, free_days, weekly_fee_l, grace_days)
VALUES (1, 14, 5, 14)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS imago_showroom_items (
    id TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('fashion', 'nature', 'home')),
    avatar_name TEXT NOT NULL DEFAULT '',
    inrealm_username TEXT NOT NULL DEFAULT '',
    model_url TEXT NOT NULL,
    thumb_url TEXT NOT NULL DEFAULT '',
    r2_item_id TEXT NOT NULL DEFAULT '',
    marketplace_url TEXT NOT NULL DEFAULT '',
    mannequin TEXT NOT NULL DEFAULT 'none',
    fashion_slot TEXT NOT NULL DEFAULT '',
    skybox_mode BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'grace', 'deleted')),
    free_until TIMESTAMPTZ NOT NULL,
    paid_until TIMESTAMPTZ,
    delete_after TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE imago_showroom_items
    ADD COLUMN IF NOT EXISTS thumb_url TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS imago_showroom_items_user_idx
    ON imago_showroom_items(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS imago_showroom_items_expiry_idx
    ON imago_showroom_items(status, delete_after);

CREATE TABLE IF NOT EXISTS imago_showroom_scenes (
    user_id UUID PRIMARY KEY REFERENCES imago_users(id) ON DELETE CASCADE,
    scene_json JSONB NOT NULL DEFAULT '{"objects":[]}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS imago_showroom_payments (
    external_tx_id TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    avatar_name TEXT NOT NULL DEFAULT '',
    avatar_uuid TEXT NOT NULL DEFAULT '',
    amount_l INTEGER NOT NULL CHECK (amount_l > 0),
    plan TEXT NOT NULL DEFAULT 'showroom_topup',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
