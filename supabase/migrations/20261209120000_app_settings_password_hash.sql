-- Household password set from the first-run setup page. Additive.
-- Stores a salted scrypt hash (see src/lib/server/password.ts), never the password.

ALTER TABLE app_settings
	ADD COLUMN IF NOT EXISTS password_hash text;
