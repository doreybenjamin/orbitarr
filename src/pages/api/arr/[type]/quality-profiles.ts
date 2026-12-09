import type { APIRoute } from 'astro';
import { listLocalQualityProfiles, syncArrCatalog } from '../../../../lib/arr/service';
import { handleRouteError, jsonError, parseArrType } from '../../../../lib/server/api';

export const prerender = false;

export const GET: APIRoute = async ({ params, url }) => {
	const type = parseArrType(params.type);
	if (!type) {
		return jsonError('Unknown Arr type', 404);
	}

	try {
		if (url.searchParams.get('refresh') === '1') {
			await syncArrCatalog(type);
			return Response.json({ qualityProfiles: await listLocalQualityProfiles(type) });
		}
		return Response.json({ qualityProfiles: await listLocalQualityProfiles(type) });
	} catch (error) {
		return handleRouteError(error);
	}
};
