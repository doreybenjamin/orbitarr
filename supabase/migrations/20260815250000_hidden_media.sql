-- Orbitarr hidden titles. Apply on the Orbitarr project only.

CREATE TABLE "hidden_media" (
	"media_id" uuid PRIMARY KEY NOT NULL REFERENCES "media"("id") ON DELETE CASCADE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
