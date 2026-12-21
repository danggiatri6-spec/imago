-- Extend the existing hashed authentication throttle table for public preview abuse controls.
-- The key_hash contains a SHA-256 digest of the immediate peer IP and Space ID; raw IPs are not stored.
ALTER TABLE imago_auth_rate_limits
    DROP CONSTRAINT IF EXISTS imago_auth_rate_limits_action_check;

ALTER TABLE imago_auth_rate_limits
    ADD CONSTRAINT imago_auth_rate_limits_action_check
    CHECK (action IN ('login', 'register', 'inrealm_preview'));
