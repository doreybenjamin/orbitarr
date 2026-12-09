import type { APIRoute } from 'astro';
import { handleRouteError, jsonError } from '../../../lib/server/api';
import { asPositiveInteger } from '../../../lib/parse';
import { FollowValidationError, followTalent } from '../../../lib/talent/service';
import { tmdb } from '../../../lib/tmdb/client';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	if (!await tmdb.isConfigured()) {
		return jsonError('TMDB_ACCESS_TOKEN is not configured', 503);
	}
	const body = (await request.json().catch(() => null)) as { tmdbId?: unknown } | null;
	const tmdbId = asPositiveInteger(body?.tmdbId);
	if (!tmdbId) {
		return jsonError('tmdbId is required', 400);
	}
	try {
		const { talent, follow, created } = await followTalent(tmdbId);
		return Response.json({
			created,
			talent: { id: talent.id, tmdbId: talent.tmdbId, name: talent.name },
			follow: {
				id: follow.id,
				followMovies: follow.followMovies,
				followSeries: follow.followSeries,
				automationEnabled: follow.automationEnabled,
				automationRoleTypes: follow.automationRoleTypes,
			},
		});
	} catch (error) {
		if (error instanceof FollowValidationError) {
			return jsonError(error.message, 400);
		}
		return handleRouteError(error);
	}
};
