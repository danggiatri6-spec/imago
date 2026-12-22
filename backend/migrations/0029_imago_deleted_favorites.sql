-- Server-side sync of locally removed favorites / inventory shortcuts.
-- Client ids may be UUIDs or local demo/sim identifiers, so item_id is TEXT.
CREATE TABLE IF NOT EXISTS imago_deleted_favorites (
    user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL CHECK (char_length(item_id) BETWEEN 1 AND 128),
    deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, item_id)
);

CREATE INDEX IF NOT EXISTS imago_deleted_favorites_user_idx
    ON imago_deleted_favorites(user_id, deleted_at DESC);
