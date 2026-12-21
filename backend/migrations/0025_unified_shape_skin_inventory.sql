-- Integrate account-owned cloud Shape and Skin assets into the unified inventory tree.
-- Keep the original asset tables and object-storage ownership model intact.
ALTER TABLE imago_shapes ADD COLUMN IF NOT EXISTS folder_id UUID;
ALTER TABLE imago_shapes ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS imago_shapes_folder_idx
    ON imago_shapes(owner_user_id, folder_id, updated_at DESC)
    WHERE deleted_at IS NULL;

ALTER TABLE imago_skins ADD COLUMN IF NOT EXISTS folder_id UUID;
ALTER TABLE imago_skins ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS imago_skins_folder_idx
    ON imago_skins(owner_user_id, folder_id, updated_at DESC)
    WHERE deleted_at IS NULL;
