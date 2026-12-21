-- 0-LI InRealm Decor Inventory & Copyable Parcel Instances
-- Supports both registered Imago users and zero-registration SL players
-- identified by SL Avatar UUID and/or normalized SL Username.

CREATE TABLE IF NOT EXISTS imago_inrealm_owned_items (
    id UUID PRIMARY KEY,
    owner_user_id UUID REFERENCES imago_users(id) ON DELETE SET NULL,
    sl_avatar_uuid TEXT NOT NULL DEFAULT '',
    sl_username TEXT NOT NULL DEFAULT '',
    asset_id TEXT NOT NULL,
    asset_url TEXT NOT NULL,
    asset_sha256 TEXT NOT NULL DEFAULT '',
    thumbnail_url TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'decor',
    allow_copy BOOLEAN NOT NULL DEFAULT TRUE,
    allow_modify BOOLEAN NOT NULL DEFAULT TRUE,
    allow_transfer BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_imago_inrealm_owned_owner
        CHECK (owner_user_id IS NOT NULL OR sl_avatar_uuid <> '' OR sl_username <> '')
);

CREATE INDEX IF NOT EXISTS idx_imago_inrealm_owned_items_owner
    ON imago_inrealm_owned_items (owner_user_id, created_at DESC)
    WHERE owner_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_imago_inrealm_owned_items_sl_avatar
    ON imago_inrealm_owned_items (sl_avatar_uuid, created_at DESC)
    WHERE sl_avatar_uuid <> '';

CREATE INDEX IF NOT EXISTS idx_imago_inrealm_owned_items_sl_username
    ON imago_inrealm_owned_items (sl_username, created_at DESC)
    WHERE sl_username <> '';

CREATE TABLE IF NOT EXISTS imago_inrealm_parcel_instances (
    id UUID PRIMARY KEY,
    parcel_uuid UUID NOT NULL,
    region_name TEXT NOT NULL DEFAULT '',
    owned_item_id UUID NOT NULL REFERENCES imago_inrealm_owned_items(id) ON DELETE CASCADE,
    owner_user_id UUID REFERENCES imago_users(id) ON DELETE SET NULL,
    owner_sl_avatar_uuid TEXT NOT NULL DEFAULT '',
    pos_x DOUBLE PRECISION NOT NULL DEFAULT 128.0,
    pos_y DOUBLE PRECISION NOT NULL DEFAULT 128.0,
    pos_z DOUBLE PRECISION NOT NULL DEFAULT 25.0,
    rot_x DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    rot_y DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    rot_z DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    rot_w DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    scale_x DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    scale_y DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    scale_z DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    revision BIGINT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_imago_inrealm_instance_owner
        CHECK (owner_user_id IS NOT NULL OR owner_sl_avatar_uuid <> '')
);

CREATE INDEX IF NOT EXISTS idx_imago_inrealm_parcel_instances_parcel
    ON imago_inrealm_parcel_instances (parcel_uuid, owned_item_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_imago_inrealm_parcel_instances_owner
    ON imago_inrealm_parcel_instances (owner_user_id, parcel_uuid)
    WHERE owner_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_imago_inrealm_parcel_instances_sl_avatar
    ON imago_inrealm_parcel_instances (owner_sl_avatar_uuid, parcel_uuid)
    WHERE owner_sl_avatar_uuid <> '';
