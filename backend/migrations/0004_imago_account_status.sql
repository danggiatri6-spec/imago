-- Account suspension is scoped to Imago identity only.
ALTER TABLE imago_users ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended'));
