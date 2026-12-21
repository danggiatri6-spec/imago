-- Associate account inventory records with an object in a scene.
-- Empty object_id represents the account-level inventory after transfer.
ALTER TABLE imago_inventory_items
    ADD COLUMN IF NOT EXISTS object_id TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS imago_inventory_object_lookup_idx
    ON imago_inventory_items(owner_user_id, object_id, updated_at DESC);
