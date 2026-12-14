import type { APIRoute } from 'astro';
import { clearSessionCookie, readSessionCookie, revokeSessions } from '../../../lib/server/auth';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	await revokeSessions(readSessionCookie(request.headers.get('cookie')));
	return new Response(null, {
		status: 303,
		headers: {
			Location: '/login',
			'set-cookie': clearSessionCookie(),
		},
	});
};
