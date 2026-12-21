-- A Parcel remains part of its parent Space/Region. Its assigned user is
-- a real Imago account, distinct from the Region owner.
ALTER TABLE imago_land_parcels
    ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES imago_users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS imago_land_parcels_owner_user_idx
    ON imago_land_parcels(owner_user_id)
    WHERE owner_user_id IS NOT NULL;
