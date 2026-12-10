-- Sign-in username chosen on the setup page, next to the password hash. Additive.
-- NULL for a password saved before this column existed: its username is "admin".

ALTER TABLE app_settings
	ADD COLUMN IF NOT EXISTS auth_username text;
