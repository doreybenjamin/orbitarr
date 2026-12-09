import type { APIRoute } from 'astro';
import { handleRouteError, jsonError } from '../../../lib/server/api';
import { tmdb } from '../../../lib/tmdb/client';
import { searchTalent } from '../../../lib/talent/service';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
	if (!await tmdb.isConfigured()) {
		return jsonError('TMDB_ACCESS_TOKEN is not configured', 503);
	}
	const query = url.searchParams.get('q') ?? '';
	if (query.trim().length < 2) {
		return Response.json({ results: [] });
	}
	try {
		const results = await searchTalent(query);
		return Response.json({ results });
	} catch (error) {
		return handleRouteError(error);
	}
};
