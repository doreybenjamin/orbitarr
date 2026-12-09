-- Speed up co-star lookups (suggested collaborators, shared credits).
CREATE INDEX IF NOT EXISTS media_credits_media_talent_idx ON media_credits (media_id, talent_id);
