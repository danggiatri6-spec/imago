-- Region/Estate settings are scoped to an Imago space (the hosted region).
CREATE TABLE IF NOT EXISTS imago_region_settings (
    space_id UUID PRIMARY KEY REFERENCES imago_spaces(id) ON DELETE CASCADE,
    disable_flying BOOLEAN NOT NULL DEFAULT false,
    disable_scripts BOOLEAN NOT NULL DEFAULT false,
    disable_physics BOOLEAN NOT NULL DEFAULT false,
    allow_damage BOOLEAN NOT NULL DEFAULT false,
    terrain_layers JSONB NOT NULL DEFAULT '[{"index":0,"name":"高度层 1","preset":"sand","customUrl":null,"tileScale":0.22},{"index":1,"name":"高度层 2","preset":"grass","customUrl":null,"tileScale":0.20},{"index":2,"name":"高度层 3","preset":"rock","customUrl":null,"tileScale":0.16},{"index":3,"name":"高度层 4","preset":"snow","customUrl":null,"tileScale":0.18}]'::jsonb,
    terrain_height_ranges JSONB NOT NULL DEFAULT '{"level1To2":0.45,"level2To3":2.35,"level3To4":4.6,"blendWidth":1.15}'::jsonb,
    covenant_text TEXT NOT NULL DEFAULT '',
    covenant_url TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS imago_estate_managers (
    space_id UUID NOT NULL REFERENCES imago_spaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    added_by UUID NOT NULL REFERENCES imago_users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (space_id, user_id)
);
CREATE INDEX IF NOT EXISTS imago_estate_managers_user_idx ON imago_estate_managers(user_id);

CREATE TABLE IF NOT EXISTS imago_estate_bans (
    space_id UUID NOT NULL REFERENCES imago_spaces(id) ON DELETE CASCADE,
    banned_user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    banned_by UUID NOT NULL REFERENCES imago_users(id),
    reason TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (space_id, banned_user_id),
    CHECK (char_length(reason) <= 500)
);
CREATE INDEX IF NOT EXISTS imago_estate_bans_user_idx ON imago_estate_bans(banned_user_id);

-- Restart is queued durably. A region worker must consume this queue before a
-- request can be considered an executed restart.
CREATE TABLE IF NOT EXISTS imago_region_restart_jobs (
    id UUID PRIMARY KEY,
    space_id UUID NOT NULL REFERENCES imago_spaces(id) ON DELETE CASCADE,
    requested_by UUID NOT NULL REFERENCES imago_users(id),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'running', 'completed', 'failed')),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    last_error TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS imago_region_restart_one_active_idx
    ON imago_region_restart_jobs(space_id) WHERE status IN ('pending', 'running');
CREATE INDEX IF NOT EXISTS imago_region_restart_pending_idx
    ON imago_region_restart_jobs(requested_at) WHERE status = 'pending';
