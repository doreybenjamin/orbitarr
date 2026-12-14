import type { APIRoute } from 'astro';
import {
	createSessionToken,
	isAuthConfigured,
	sessionCookie,
	verifyCredentials,
} from '../../../lib/server/auth';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	if (!(await isAuthConfigured())) {
		return Response.json({ error: 'Orbitarr is not set up yet. Open /setup to choose a password.' }, { status: 503 });
	}

	const body = (await request.json().catch(() => null)) as { username?: string; password?: string } | null;
	if (
		typeof body?.username !== 'string' ||
		typeof body.password !== 'string' ||
		!(await verifyCredentials(body.username, body.password))
	) {
		return Response.json({ error: 'Invalid username or password' }, { status: 401 });
	}

	return new Response(JSON.stringify({ ok: true }), {
		status: 200,
		headers: {
			'content-type': 'application/json',
			'set-cookie': sessionCookie(await createSessionToken()),
		},
	});
};
