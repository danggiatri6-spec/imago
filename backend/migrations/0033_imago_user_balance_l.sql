-- Creator wallet balance shown next to the username in Creator Studio.
-- Denominated in Linden dollars (L$); defaults to 0 for existing and new accounts.
ALTER TABLE imago_users ADD COLUMN IF NOT EXISTS balance_l BIGINT NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'imago_users_balance_l_non_negative'
    ) THEN
        ALTER TABLE imago_users
            ADD CONSTRAINT imago_users_balance_l_non_negative CHECK (balance_l >= 0);
    END IF;
END
$$;