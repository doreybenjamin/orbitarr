-- Orbitarr TMDb list cache (trending). Apply on the Orbitarr project only.

CREATE TABLE "tmdb_lists" (
	"list_key" text PRIMARY KEY NOT NULL,
	"tmdb_ids" integer[] DEFAULT '{}' NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "tmdb_lists" ENABLE ROW LEVEL SECURITY;
