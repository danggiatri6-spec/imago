-- Unified tree inventory shared by scripts, notecards and 0-LI InRealm decor.
-- Existing asset rows are preserved; folder_id is nullable during the compatibility rollout.
CREATE TABLE IF NOT EXISTS imago_inventory_folders (
    id UUID PRIMARY KEY,
    owner_user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    parent_id UUID REFERENCES imago_inventory_folders(id) ON DELETE CASCADE,
    folder_key TEXT NOT NULL,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(owner_user_id, folder_key),
    UNIQUE(owner_user_id, id)
);
CREATE INDEX IF NOT EXISTS imago_inventory_folders_tree_idx
    ON imago_inventory_folders(owner_user_id, parent_id, sort_order, name);

ALTER TABLE imago_inventory_items
    ADD COLUMN IF NOT EXISTS folder_id UUID;
ALTER TABLE imago_inventory_items
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS imago_inventory_items_folder_idx
    ON imago_inventory_items(owner_user_id, folder_id, updated_at DESC)
    WHERE deleted_at IS NULL;

ALTER TABLE imago_inrealm_owned_items
    ADD COLUMN IF NOT EXISTS folder_id UUID;
ALTER TABLE imago_inrealm_owned_items
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS imago_inrealm_owned_items_folder_idx
    ON imago_inrealm_owned_items(owner_user_id, folder_id, created_at DESC)
    WHERE owner_user_id IS NOT NULL AND deleted_at IS NULL;

-- System folder keys are stable API identifiers. Folders are materialized lazily
-- per user by the unified inventory endpoint, so this migration creates no fake users.
