CREATE TABLE IF NOT EXISTS imago_land_access_entries (
    parcel_id UUID NOT NULL REFERENCES imago_land_parcels(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    access_type TEXT NOT NULL CHECK (access_type IN ('allow', 'ban')),
    reason TEXT NOT NULL DEFAULT '' CHECK (char_length(reason) <= 500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (parcel_id, user_id)
);
CREATE INDEX IF NOT EXISTS imago_land_access_user_idx
    ON imago_land_access_entries(user_id);
