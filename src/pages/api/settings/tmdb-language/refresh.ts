import type { APIRoute } from 'astro';
import { recordActivity } from '../../../../lib/activity';
import { handleRouteError } from '../../../../lib/server/api';
import { queueCachedTmdbTextRefresh } from '../../../../lib/settings/tmdb-language';

export const prerender = false;

export const POST: APIRoute = async () => {
	try {
		await queueCachedTmdbTextRefresh();
		await recordActivity({
			action: 'tmdb_language_refresh',
			entityType: 'settings',
			entityId: 'household',
		});
		return Response.json({ ok: true });
	} catch (error) {
		return handleRouteError(error);
	}
};
