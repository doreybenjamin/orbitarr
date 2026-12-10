-- New follows default to manual Add to Radarr/Sonarr only (no auto-push).
alter table talent_follows
	alter column automation_enabled set default false;
