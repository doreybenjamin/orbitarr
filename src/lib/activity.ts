import { getDb } from './db/client';
import { activityEvents } from './db/schema';

export async function recordActivity(input: {
	action: string;
	entityType?: string;
	entityId?: string;
	detail?: Record<string, unknown>;
}): Promise<void> {
	await getDb().insert(activityEvents).values({
		action: input.action,
		entityType: input.entityType ?? null,
		entityId: input.entityId ?? null,
		detail: input.detail ?? null,
	});
}

export function describeActivity(action: string, detail: Record<string, unknown> | null | undefined): string {
	const title =
		typeof detail?.title === 'string'
			? detail.title
			: typeof detail?.name === 'string'
				? detail.name
				: null;
	const reason = typeof detail?.reason === 'string' ? detail.reason : null;
	const missing = typeof detail?.missing === 'number' ? detail.missing : null;

	switch (action) {
		case 'movie_added':
			return `${title ?? 'Movie'} added to Radarr${reason === 'manual' ? ' (manual)' : ' (automation)'}`;
		case 'series_added':
			return `${title ?? 'Series'} added to Sonarr${reason === 'manual' ? ' (manual)' : ' (automation)'}`;
		case 'talent_followed':
			return `Following ${title ?? 'talent'}`;
		case 'talent_unfollowed':
			return 'Stopped following talent';
		case 'projects_discovered':
			return `${title ?? 'Talent'}: ${missing ?? 0} project(s) missing from *arr`;
		case 'media_hidden':
			return `${title ?? 'Title'} hidden — it will not be added automatically`;
		case 'media_unhidden':
			return `${title ?? 'Title'} shown again`;
		case 'arr_media_updated':
			return `${title ?? 'Title'} updated in ${detail?.target === 'sonarr' ? 'Sonarr' : 'Radarr'} (profile/tags)`;
		case 'tmdb_language_set':
			return `TMDB content language set to ${typeof detail?.language === 'string' ? detail.language : 'the selected locale'}`;
		case 'tmdb_language_refresh':
			return 'Queued a refresh of cached TMDB text. Follows and library links are kept';
		default:
			return title ? `${action} · ${title}` : action;
	}
}
