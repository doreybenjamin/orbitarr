import type { APIRoute } from 'astro';
import { syncArrCatalog, testArrConnection } from '../../../../lib/arr/service';
import { handleRouteError, jsonError, parseArrType } from '../../../../lib/server/api';

export const prerender = false;

export const POST: APIRoute = async ({ params, request }) => {
	const type = parseArrType(params.type);
	if (!type) {
		return jsonError('Unknown Arr type', 404);
	}

	const body = (await request.json().catch(() => ({}))) as {
		baseUrl?: string;
		apiKey?: string;
	};

	const override =
		body.baseUrl?.trim() && body.apiKey?.trim()
			? { baseUrl: body.baseUrl.trim(), apiKey: body.apiKey.trim() }
			: undefined;

	try {
		const result = await testArrConnection(type, override);
		let catalog: Awaited<ReturnType<typeof syncArrCatalog>> | null = null;
		if (result.ok && !override) {
			catalog = await syncArrCatalog(type);
		}
		return Response.json({ ...result, catalog });
	} catch (error) {
		return handleRouteError(error);
	}
};
