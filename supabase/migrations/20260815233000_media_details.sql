-- Orbitarr only. Title page metadata: genres, season/episode counts, credits cache marker.

ALTER TABLE "media"
	ADD COLUMN IF NOT EXISTS "genres" jsonb,
	ADD COLUMN IF NOT EXISTS "season_count" integer,
	ADD COLUMN IF NOT EXISTS "episode_count" integer,
	ADD COLUMN IF NOT EXISTS "credits_synced_at" timestamp with time zone;
