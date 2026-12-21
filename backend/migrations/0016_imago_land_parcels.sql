-- Persistent parcel geometry and ownership/settings for each hosted Space.
CREATE TABLE IF NOT EXISTS imago_space_land_settings (
    space_id UUID PRIMARY KEY REFERENCES imago_spaces(id) ON DELETE CASCADE,
    region_size_m INTEGER NOT NULL CHECK (region_size_m BETWEEN 16 AND 4096 AND region_size_m % 4 = 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS imago_land_parcels (
    id UUID PRIMARY KEY,
    space_id UUID NOT NULL REFERENCES imago_spaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    owner_label TEXT NOT NULL DEFAULT '',
    min_x DOUBLE PRECISION NOT NULL,
    max_x DOUBLE PRECISION NOT NULL,
    min_z DOUBLE PRECISION NOT NULL,
    max_z DOUBLE PRECISION NOT NULL,
    for_sale BOOLEAN NOT NULL DEFAULT false,
    price BIGINT NOT NULL DEFAULT 0 CHECK (price >= 0),
    flags JSONB NOT NULL DEFAULT '{"allowBuild":true,"allowFly":true,"allowScripts":true,"safeZone":false,"publicEntry":true}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (min_x < max_x AND min_z < max_z),
    CHECK (jsonb_typeof(flags) = 'object')
);
CREATE INDEX IF NOT EXISTS imago_land_parcels_space_idx
    ON imago_land_parcels(space_id, created_at);
