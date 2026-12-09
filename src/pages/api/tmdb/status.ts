import type { APIRoute } from 'astro';
import { env } from '../../../lib/server/env';

export const prerender = false;

export const GET: APIRoute = async () => {
	return Response.json({
		configured: Boolean(env.tmdbAccessToken || env.tmdbApiKey),
	});
};
