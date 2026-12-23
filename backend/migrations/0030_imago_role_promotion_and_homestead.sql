-- Role model:
--   * Unregistered visitors are Explorers (client-side only; no platform account).
--   * Public registration always creates a Player with one personal land grant
--     (Homestead Space + Parcel). Creator permissions apply on that own land only.
--   * Global Creator status is never self-assigned. A Player must submit a
--     promotion request that an Admin explicitly approves.

CREATE TABLE IF NOT EXISTS imago_user_homesteads (
    user_id UUID PRIMARY KEY REFERENCES imago_users(id) ON DELETE CASCADE,
    space_id UUID NOT NULL UNIQUE REFERENCES imago_spaces(id) ON DELETE CASCADE,
    parcel_id UUID REFERENCES imago_land_parcels(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS imago_creator_promotion_requests (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 10 AND 1000),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by UUID REFERENCES imago_users(id) ON DELETE SET NULL,
    review_note TEXT NOT NULL DEFAULT '' CHECK (char_length(review_note) <= 500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS imago_creator_promotion_one_pending_idx
    ON imago_creator_promotion_requests(user_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS imago_creator_promotion_status_idx
    ON imago_creator_promotion_requests(status, created_at DESC);
