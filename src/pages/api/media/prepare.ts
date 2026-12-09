import type { APIRoute } from 'astro';
import { MediaPrepareError, prepareMediaPage } from '../../../lib/media/prepare';
import { handleRouteError, jsonError } from '../../../lib/server/api';
import { tmdb } from '../../../lib/tmdb/client';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	if (!await tmdb.isConfigured()) {
		return jsonError('TMDB_ACCESS_TOKEN is not configured', 503);
	}
	const body = (await request.json().catch(() => null)) as {
		type?: unknown;
		tmdbId?: unknown;
	} | null;
	const type = body?.type;
	const tmdbId = Number(body?.tmdbId);
	if (type !== 'movie' && type !== 'series') {
		return jsonError('Invalid media type', 400);
	}
	if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
		return jsonError('Invalid TMDb media id', 400);
	}

	try {
		const url = await prepareMediaPage(type, tmdbId);
		return Response.json({ url });
	} catch (error) {
		if (error instanceof MediaPrepareError) {
			return jsonError(error.message, 502);
		}
		return handleRouteError(error);
	}
};
