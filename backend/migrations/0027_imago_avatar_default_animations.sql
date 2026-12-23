-- Per-state, per-gender Second Life BVH defaults selected from the platform Inventory.
CREATE TABLE IF NOT EXISTS imago_avatar_default_animations (
    state_id TEXT PRIMARY KEY CHECK (char_length(state_id) BETWEEN 1 AND 40),
    male_asset_id UUID REFERENCES imago_inventory_assets(id) ON DELETE SET NULL,
    female_asset_id UUID REFERENCES imago_inventory_assets(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
