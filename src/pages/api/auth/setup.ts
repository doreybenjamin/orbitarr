import type { APIRoute } from 'astro';
import { createSessionToken, sessionCookie, setInitialCredentials } from '../../../lib/server/auth';
import { MIN_PASSWORD_LENGTH } from '../../../lib/server/password';
import { MAX_USERNAME_LENGTH, normalizeUsername } from '../../../lib/server/username';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	const body = (await request.json().catch(() => null)) as { username?: string; password?: string } | null;
	const username = normalizeUsername(body?.username);
	if (!username) {
		return Response.json(
			{ error: `Choose a username of ${MAX_USERNAME_LENGTH} characters at most.` },
			{ status: 400 },
		);
	}
	const password = body?.password;
	if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH || password.length > 200) {
		return Response.json(
			{ error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.` },
			{ status: 400 },
		);
	}

	if (!(await setInitialCredentials(username, password))) {
		return Response.json({ error: 'A password is already set. Sign in instead.' }, { status: 409 });
	}

	return new Response(JSON.stringify({ ok: true }), {
		status: 200,
		headers: {
			'content-type': 'application/json',
			'set-cookie': sessionCookie(await createSessionToken()),
		},
	});
};
