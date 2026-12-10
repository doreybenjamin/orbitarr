-- Speed up library pagination (filter by type, order by title).
CREATE INDEX IF NOT EXISTS media_type_title_idx ON media (type, title);
