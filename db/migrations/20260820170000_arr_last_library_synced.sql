-- Track last successful Arr library sync for TTL-based enqueue (avoid re-sync every tick).
alter table public.arr_instances
	add column if not exists last_library_synced_at timestamptz;
