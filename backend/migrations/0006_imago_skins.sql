-- Complete .imskin packages are stored in Imago's account-scoped PostgreSQL database.
-- This is independent of InRealm and does not require a separate browser-local store.
CREATE TABLE IF NOT EXISTS imago_skins (
    id TEXT PRIMARY KEY CHECK (id LIKE 'mh-custom-skin-%' AND char_length(id) BETWEEN 10 AND 80),
    owner_user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    mime_type TEXT NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp')),
    package_bytes BYTEA NOT NULL CHECK (octet_length(package_bytes) BETWEEN 1 AND 23068672),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS imago_skins_owner_created_idx ON imago_skins(owner_user_id, created_at DESC);
