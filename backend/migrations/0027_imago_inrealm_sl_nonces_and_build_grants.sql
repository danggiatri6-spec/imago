-- Replay protection for InRealm SL Viewer HMAC signatures and explicit
-- per-parcel build grants used by the decor instance endpoints.

CREATE TABLE IF NOT EXISTS imago_inrealm_sl_nonces (
    nonce_hash BYTEA PRIMARY KEY,
    avatar_uuid TEXT NOT NULL DEFAULT '',
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_imago_inrealm_sl_nonces_expires
    ON imago_inrealm_sl_nonces (expires_at);

-- Explicit "may build on this parcel" grants. Parcel ownership, space
-- ownership and estate managers are checked directly against
-- imago_land_parcels / imago_spaces / imago_estate_managers; this table
-- covers the remaining cases (co-builders, contractors, SL avatars that are
-- not linked to an Imago account).
CREATE TABLE IF NOT EXISTS imago_inrealm_parcel_build_grants (
    id UUID PRIMARY KEY,
    parcel_uuid UUID NOT NULL,
    grantee_user_id UUID REFERENCES imago_users(id) ON DELETE CASCADE,
    grantee_sl_avatar_uuid TEXT NOT NULL DEFAULT '',
    granted_by UUID REFERENCES imago_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_imago_inrealm_build_grant_grantee
        CHECK (grantee_user_id IS NOT NULL OR grantee_sl_avatar_uuid <> '')
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_imago_inrealm_build_grants_user
    ON imago_inrealm_parcel_build_grants (parcel_uuid, grantee_user_id)
    WHERE grantee_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_imago_inrealm_build_grants_sl_avatar
    ON imago_inrealm_parcel_build_grants (parcel_uuid, grantee_sl_avatar_uuid)
    WHERE grantee_sl_avatar_uuid <> '';
