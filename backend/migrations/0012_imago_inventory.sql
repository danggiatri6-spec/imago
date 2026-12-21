-- Account-owned script and notecard inventory with server-authoritative permissions.
CREATE TABLE IF NOT EXISTS imago_inventory_items (
    id UUID PRIMARY KEY,
    owner_user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    item_type TEXT NOT NULL CHECK (item_type IN ('script', 'notecard')),
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    content TEXT NOT NULL DEFAULT '',
    allow_copy BOOLEAN NOT NULL DEFAULT TRUE,
    allow_modify BOOLEAN NOT NULL DEFAULT TRUE,
    allow_transfer BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS imago_inventory_owner_updated_idx
    ON imago_inventory_items(owner_user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS imago_inventory_transfer_lookup_idx
    ON imago_inventory_items(id, allow_transfer);
