import type { APIRoute } from 'astro';
import { handleRouteError } from '../../../../lib/server/api';
import { resolveTmdbAuth } from '../../../../lib/settings/service-credentials';

export const prerender = false;

export const POST: APIRoute = async () => {
	try {
		const auth = await resolveTmdbAuth();
		if (!auth) {
			return Response.json({ ok: false, error: 'TMDB is not configured' }, { status: 400 });
		}
		const url = new URL('/3/configuration', 'https://api.themoviedb.org');
		const headers: Record<string, string> = { Accept: 'application/json' };
		if ('bearer' in auth) {
			headers.Authorization = `Bearer ${auth.bearer}`;
		} else {
			url.searchParams.set('api_key', auth.apiKey);
		}
		const response = await fetch(url, { headers, signal: AbortSignal.timeout(8_000) });
		if (!response.ok) {
			return Response.json(
				{ ok: false, error: `TMDB rejected the credential (${response.status})` },
				{ status: 502 },
			);
		}
		return Response.json({ ok: true });
	} catch (error) {
		return handleRouteError(error);
	}
};
