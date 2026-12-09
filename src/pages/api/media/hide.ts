import type { APIRoute } from 'astro';
import { asPositiveInteger } from '../../../lib/parse';
import { setMediaHidden } from '../../../lib/media/hide';
import { handleRouteError, jsonError } from '../../../lib/server/api';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	const body = (await request.json().catch(() => null)) as {
		type?: unknown;
		tmdbId?: unknown;
		hidden?: unknown;
	} | null;
	const type = body?.type === 'movie' || body?.type === 'series' ? body.type : null;
	const tmdbId = asPositiveInteger(body?.tmdbId);
	if (!type || !tmdbId || typeof body?.hidden !== 'boolean') {
		return jsonError('type, tmdbId, and hidden are required', 400);
	}
	try {
		const result = await setMediaHidden({ type, tmdbId, hidden: body.hidden });
		if (!result) {
			return jsonError('Title is not in the local cache', 404);
		}
		return Response.json({ ok: true, hidden: result.hidden });
	} catch (error) {
		return handleRouteError(error);
	}
};
