import type { APIRoute } from 'astro';
import { handleRouteError, jsonError } from '../../../lib/server/api';
import { parseSearchPage, parseSearchScope, searchCatalog } from '../../../lib/search/service';
import { tmdb } from '../../../lib/tmdb/client';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
	if (!await tmdb.isConfigured()) {
		return jsonError('TMDB_ACCESS_TOKEN is not configured', 503);
	}
	const query = url.searchParams.get('q') ?? '';
	const scope = parseSearchScope(url.searchParams.get('type'));
	const page = parseSearchPage(url.searchParams.get('page'));
	try {
		const payload = await searchCatalog(query, scope, page);
		return Response.json(payload);
	} catch (error) {
		return handleRouteError(error);
	}
};
