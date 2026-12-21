ALTER TABLE imago_inventory_items
    ADD COLUMN IF NOT EXISTS script_language TEXT NOT NULL DEFAULT 'lsl'
    CHECK (script_language IN ('lsl', 'lua', 'mono-csharp'));
