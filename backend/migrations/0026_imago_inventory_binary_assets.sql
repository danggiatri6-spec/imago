-- Account-owned binary assets beyond Shape/Skin and scripts/notecards.
-- Metadata and private S3/R2 object keys are stored here; bytes never enter the
-- unified inventory JSON response. Asset uploads are added by the asset API.
CREATE TABLE IF NOT EXISTS imago_inventory_assets (
    id UUID PRIMARY KEY,
    owner_user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    asset_type TEXT NOT NULL CHECK (asset_type IN (
        'clothing', 'object', 'landmark', 'texture', 'material',
        'animation', 'sound', 'gesture', 'snapshot'
    )),
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    file_name TEXT NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 255),
    content_type TEXT NOT NULL CHECK (char_length(content_type) BETWEEN 1 AND 120),
    storage_key TEXT NOT NULL UNIQUE,
    byte_size BIGINT NOT NULL CHECK (byte_size BETWEEN 1 AND 104857600),
    category TEXT NOT NULL DEFAULT '',
    folder_id UUID,
    deleted_at TIMESTAMPTZ,
    allow_copy BOOLEAN NOT NULL DEFAULT TRUE,
    allow_modify BOOLEAN NOT NULL DEFAULT TRUE,
    allow_transfer BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS imago_inventory_assets_folder_idx
    ON imago_inventory_assets(owner_user_id, folder_id, updated_at DESC)
    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS imago_inventory_assets_type_idx
    ON imago_inventory_assets(owner_user_id, asset_type, updated_at DESC)
    WHERE deleted_at IS NULL;
