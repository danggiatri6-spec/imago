-- Spatial anchors & 10-minute ephemeral preview sessions for InRealm SL Viewer (inrealm.cc)

CREATE TABLE IF NOT EXISTS imago_space_inrealm_placements (
    space_id UUID PRIMARY KEY REFERENCES imago_spaces(id) ON DELETE CASCADE,
    region_name TEXT NOT NULL DEFAULT '',
    parcel_uuid TEXT NOT NULL DEFAULT '',
    anchor_x DOUBLE PRECISION NOT NULL DEFAULT 128.0,
    anchor_y DOUBLE PRECISION NOT NULL DEFAULT 128.0,
    anchor_z DOUBLE PRECISION NOT NULL DEFAULT 25.0,
    yaw_degrees DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    footprint_x DOUBLE PRECISION NOT NULL DEFAULT 32.0,
    footprint_y DOUBLE PRECISION NOT NULL DEFAULT 32.0,
    allow_relative_fallback BOOLEAN NOT NULL DEFAULT FALSE,
    preview_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    scene_pack_manifest JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_by UUID REFERENCES imago_users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS imago_inrealm_preview_sessions (
    id UUID PRIMARY KEY,
    space_id UUID NOT NULL REFERENCES imago_spaces(id) ON DELETE CASCADE,
    viewer_subject TEXT NOT NULL,
    token_hash BYTEA NOT NULL UNIQUE,
    ttl_seconds INTEGER NOT NULL DEFAULT 600,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_imago_inrealm_preview_sessions_cooldown
    ON imago_inrealm_preview_sessions (space_id, viewer_subject, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_imago_inrealm_preview_sessions_expires
    ON imago_inrealm_preview_sessions (expires_at);
