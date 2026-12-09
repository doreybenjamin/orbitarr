-- Encrypted TMDB credentials for the household. Additive.
-- Values are AES-GCM payloads (see src/lib/server/crypto.ts), never plaintext.

ALTER TABLE app_settings
	ADD COLUMN IF NOT EXISTS encrypted_tmdb_access_token text,
	ADD COLUMN IF NOT EXISTS encrypted_tmdb_api_key text;
