-- Display names are part of Imago's independent account profile.
ALTER TABLE imago_users ADD COLUMN IF NOT EXISTS display_name TEXT NOT NULL DEFAULT '';
