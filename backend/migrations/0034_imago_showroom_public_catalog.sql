-- Public Showroom catalog thumbnails and creator environment scenes.
-- Keep this migration idempotent so deploys that already ran the API bootstrap
-- schema can safely apply the canonical migration as well.
ALTER TABLE imago_showroom_items
    ADD COLUMN IF NOT EXISTS thumb_url TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS imago_showroom_scenes (
    user_id UUID PRIMARY KEY REFERENCES imago_users(id) ON DELETE CASCADE,
    scene_json JSONB NOT NULL DEFAULT '{"objects":[]}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
