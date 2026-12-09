import type { APIRoute } from 'astro';
import { createSessionToken, sessionCookie, setInitialPassword } from '../../../lib/server/auth';
import { MIN_PASSWORD_LENGTH } from '../../../lib/server/password';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	const body = (await request.json().catch(() => null)) as { password?: string } | null;
	const password = body?.password;
	if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH || password.length > 200) {
		return Response.json(
			{ error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.` },
			{ status: 400 },
		);
	}

	if (!(await setInitialPassword(password))) {
		return Response.json({ error: 'A password is already set. Sign in instead.' }, { status: 409 });
	}

	return new Response(JSON.stringify({ ok: true }), {
		status: 200,
		headers: {
			'content-type': 'application/json',
			'set-cookie': sessionCookie(createSessionToken()),
		},
	});
};
