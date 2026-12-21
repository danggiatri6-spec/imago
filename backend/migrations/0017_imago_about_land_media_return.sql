ALTER TABLE imago_land_parcels
    ADD COLUMN IF NOT EXISTS auto_return_minutes INTEGER NOT NULL DEFAULT 0
        CHECK (auto_return_minutes BETWEEN 0 AND 43200),
    ADD COLUMN IF NOT EXISTS media_url TEXT NOT NULL DEFAULT ''
        CHECK (char_length(media_url) <= 2048),
    ADD COLUMN IF NOT EXISTS music_url TEXT NOT NULL DEFAULT ''
        CHECK (char_length(music_url) <= 2048);
