-- Move new Imago Skin packages to private S3-compatible object storage.
-- Existing BYTEA packages remain readable and are preserved in place.
ALTER TABLE imago_skins ADD COLUMN IF NOT EXISTS storage_key TEXT;
ALTER TABLE imago_skins ADD COLUMN IF NOT EXISTS package_size BIGINT NOT NULL DEFAULT 0;

UPDATE imago_skins
SET package_size = octet_length(package_bytes)
WHERE package_size = 0 AND package_bytes IS NOT NULL;

ALTER TABLE imago_skins ALTER COLUMN package_bytes DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS imago_skins_storage_key_unique
    ON imago_skins(storage_key) WHERE storage_key IS NOT NULL;

ALTER TABLE imago_skins
    ADD CONSTRAINT imago_skins_storage_location_check
    CHECK (
        (package_bytes IS NOT NULL AND storage_key IS NULL)
        OR
        (package_bytes IS NULL AND storage_key IS NOT NULL)
    );
