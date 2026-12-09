-- Household TMDB content language. Additive: no existing rows are rewritten.
-- Apply on the Orbitarr database before deploying code that reads app_settings.

CREATE TABLE IF NOT EXISTS app_settings (
	id text PRIMARY KEY,
	tmdb_language text,
	updated_at timestamp with time zone DEFAULT now() NOT NULL
);
