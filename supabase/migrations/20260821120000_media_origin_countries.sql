-- Orbitarr only. Origin countries for catalog filters (ISO 3166-1 alpha-2 from TMDb).

ALTER TABLE "media"
	ADD COLUMN IF NOT EXISTS "origin_countries" jsonb;
