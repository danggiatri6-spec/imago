-- Space records and occupancy snapshots for occupancy-based billing.
-- Pricing, currency, billing mode and payment provider are configuration values
-- (see backend/internal/billing); no price is stored in this migration.

CREATE TABLE IF NOT EXISTS imago_spaces (
  id UUID PRIMARY KEY,
  owner_user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 1 AND 80),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','suspended','deletion_pending')),
  li_used INTEGER NOT NULL DEFAULT 0 CHECK (li_used >= 0),
  li_capacity INTEGER NOT NULL DEFAULT 5000 CHECK (li_capacity >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS imago_spaces_owner_idx ON imago_spaces(owner_user_id);
CREATE INDEX IF NOT EXISTS imago_spaces_public_idx ON imago_spaces(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS imago_space_usage_snapshots (
  id UUID PRIMARY KEY,
  space_id UUID NOT NULL REFERENCES imago_spaces(id) ON DELETE CASCADE,
  li_used INTEGER NOT NULL CHECK (li_used >= 0),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS imago_space_usage_space_time_idx ON imago_space_usage_snapshots(space_id, recorded_at DESC);
