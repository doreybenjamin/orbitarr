-- Orbitarr Phase 8 query indexes. Apply on the Orbitarr project only.

CREATE INDEX IF NOT EXISTS arr_media_has_file_idx ON arr_media (has_file);
CREATE INDEX IF NOT EXISTS sync_jobs_status_completed_idx ON sync_jobs (status, completed_at);
CREATE INDEX IF NOT EXISTS media_poster_missing_idx ON media (id) WHERE poster_path IS NULL;
CREATE INDEX IF NOT EXISTS sync_jobs_queued_entity_idx ON sync_jobs (job_type, entity_type, entity_id)
	WHERE status = 'queued';
