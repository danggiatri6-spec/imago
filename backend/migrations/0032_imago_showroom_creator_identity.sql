-- SL Showroom / Creator identity profile.
-- avatar_name is the SL avatar's display name; inrealm_username is the
-- SL-style username (lowercase "firstname.lastname") used by the InRealm SL Viewer.
ALTER TABLE imago_users ADD COLUMN IF NOT EXISTS avatar_name TEXT NOT NULL DEFAULT '';
ALTER TABLE imago_users ADD COLUMN IF NOT EXISTS inrealm_username TEXT NOT NULL DEFAULT '';

-- InRealm usernames are unique among accounts that set one (legacy rows default to '').
CREATE UNIQUE INDEX IF NOT EXISTS imago_users_inrealm_username_unique
    ON imago_users (lower(inrealm_username))
    WHERE inrealm_username <> '';
