-- Shared EEP/Windlight environment overrides for hosted Regions and Parcels.
ALTER TABLE imago_region_settings
    ADD COLUMN IF NOT EXISTS environment JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(environment) = 'object');

ALTER TABLE imago_land_parcels
    ADD COLUMN IF NOT EXISTS environment JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(environment) = 'object');
