-- Orbitarr Phase 2 indexes. Apply on the Orbitarr Supabase project only.

ALTER TABLE "media_credits" ALTER COLUMN "job" SET DEFAULT '';
ALTER TABLE "media_credits" ALTER COLUMN "character" SET DEFAULT '';
UPDATE "media_credits" SET "job" = '' WHERE "job" IS NULL;
UPDATE "media_credits" SET "character" = '' WHERE "character" IS NULL;
ALTER TABLE "media_credits" ALTER COLUMN "job" SET NOT NULL;
ALTER TABLE "media_credits" ALTER COLUMN "character" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "media_credits_identity_idx"
	ON "media_credits" ("media_id", "talent_id", "credit_type", "job", "character");

CREATE INDEX IF NOT EXISTS "media_last_synced_at_idx" ON "media" ("last_synced_at");
