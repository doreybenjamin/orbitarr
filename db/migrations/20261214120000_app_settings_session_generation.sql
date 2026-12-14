-- Logging out moves this on, which ends every session signed before. Additive.

ALTER TABLE app_settings
	ADD COLUMN IF NOT EXISTS session_generation integer NOT NULL DEFAULT 0;
