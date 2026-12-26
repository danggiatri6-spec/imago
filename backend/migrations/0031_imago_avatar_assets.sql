-- Platform-wide default Avatar assets managed by Admins.
-- Uploads start in 'draft' and become visible in the default library once 'published'.
CREATE TABLE IF NOT EXISTS imago_avatar_assets (
    id UUID PRIMARY KEY,
    asset_type TEXT NOT NULL CHECK (asset_type IN ('avatar', 'shape', 'skin', 'clothing', 'accessory', 'texture')),
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
    format TEXT NOT NULL,
    content_type TEXT NOT NULL,
    storage_key TEXT NOT NULL UNIQUE,
    byte_size BIGINT NOT NULL CHECK (byte_size > 0 AND byte_size <= 209715200),
    sha256 TEXT NOT NULL,
    is_builtin BOOLEAN NOT NULL DEFAULT TRUE,
    publication_state TEXT NOT NULL DEFAULT 'draft' CHECK (publication_state IN ('draft', 'published', 'archived')),
    compatibility JSONB NOT NULL DEFAULT '{}'::jsonb,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    uploaded_by UUID REFERENCES imago_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS imago_avatar_assets_state_type_idx
    ON imago_avatar_assets (publication_state, asset_type, created_at DESC);
