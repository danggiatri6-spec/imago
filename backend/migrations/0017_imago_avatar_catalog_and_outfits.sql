-- Platform-managed avatar assets and screenshot-backed outfit presets.
-- Admin-published assets are shared as Imago built-ins; user uploads remain account-scoped.
CREATE TABLE IF NOT EXISTS imago_avatar_assets (
    id UUID PRIMARY KEY,
    owner_user_id UUID REFERENCES imago_users(id) ON DELETE SET NULL,
    asset_type TEXT NOT NULL CHECK (asset_type IN ('avatar', 'shape', 'skin', 'clothing', 'accessory', 'texture')),
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
    format TEXT NOT NULL CHECK (char_length(format) BETWEEN 1 AND 16),
    content_type TEXT NOT NULL CHECK (char_length(content_type) BETWEEN 1 AND 128),
    storage_key TEXT NOT NULL UNIQUE,
    thumbnail_storage_key TEXT,
    byte_size BIGINT NOT NULL CHECK (byte_size > 0 AND byte_size <= 209715200),
    sha256_hex TEXT NOT NULL CHECK (sha256_hex ~ '^[0-9a-f]{64}$'),
    compatibility JSONB NOT NULL DEFAULT '{}'::jsonb,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    publication_state TEXT NOT NULL DEFAULT 'draft' CHECK (publication_state IN ('draft', 'published', 'archived')),
    is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_by UUID REFERENCES imago_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (NOT is_builtin OR publication_state = 'published')
);
CREATE INDEX IF NOT EXISTS imago_avatar_assets_catalog_idx
    ON imago_avatar_assets(asset_type, sort_order, name)
    WHERE publication_state = 'published';
CREATE INDEX IF NOT EXISTS imago_avatar_assets_owner_idx
    ON imago_avatar_assets(owner_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS imago_avatar_outfit_presets (
    id UUID PRIMARY KEY,
    owner_user_id UUID REFERENCES imago_users(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 64),
    description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
    asset_manifest JSONB NOT NULL CHECK (jsonb_typeof(asset_manifest) = 'object'),
    screenshot_storage_key TEXT,
    screenshot_content_type TEXT CHECK (screenshot_content_type IS NULL OR screenshot_content_type IN ('image/jpeg', 'image/webp', 'image/png')),
    screenshot_byte_size BIGINT CHECK (screenshot_byte_size IS NULL OR screenshot_byte_size BETWEEN 1 AND 1048576),
    is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
    publication_state TEXT NOT NULL DEFAULT 'private' CHECK (publication_state IN ('private', 'published', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (NOT is_builtin OR (owner_user_id IS NULL AND publication_state = 'published')),
    CHECK ((screenshot_storage_key IS NULL) = (screenshot_content_type IS NULL)),
    CHECK ((screenshot_storage_key IS NULL) = (screenshot_byte_size IS NULL))
);
CREATE INDEX IF NOT EXISTS imago_avatar_outfit_presets_owner_idx
    ON imago_avatar_outfit_presets(owner_user_id, updated_at DESC)
    WHERE NOT is_builtin;
CREATE INDEX IF NOT EXISTS imago_avatar_outfit_presets_builtin_idx
    ON imago_avatar_outfit_presets(updated_at DESC)
    WHERE is_builtin AND publication_state = 'published';
