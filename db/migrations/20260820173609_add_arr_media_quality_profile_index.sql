-- Cover the nullable FK used when joining and updating Arr quality profiles.
-- Production is created concurrently before this migration is recorded; IF NOT EXISTS
-- keeps the migration deterministic for production and creates it on fresh databases.
SET lock_timeout = '2s';
CREATE INDEX IF NOT EXISTS arr_media_quality_profile_id_idx
	ON public.arr_media (quality_profile_id);
