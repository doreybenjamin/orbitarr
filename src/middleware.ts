import { defineMiddleware } from 'astro:middleware';
import { isAuthConfigured, isValidSessionToken, readSessionCookie } from './lib/server/auth';

const PUBLIC_PATHS = new Set(['/login', '/setup', '/api/auth/login', '/api/auth/setup', '/api/auth/logout']);

const SECURITY_HEADERS = {
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	'X-Frame-Options': 'DENY',
	'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
	'Content-Security-Policy':
		"default-src 'self'; img-src 'self' https://image.tmdb.org data:; font-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' https://*.ingest.sentry.io https://*.ingest.de.sentry.io https://*.ingest.us.sentry.io; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

function withSecurityHeaders(response: Response, url: URL, request: Request): Response {
	for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
		if (key === 'Content-Security-Policy' && import.meta.env.DEV) {
			continue;
		}
		response.headers.set(key, value);
	}
	const proto = request.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '');
	if (proto === 'https') {
		response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
	}
	if (url.pathname.startsWith('/_astro') || url.pathname.startsWith('/favicon')) {
		// Never cache missing asset responses as immutable — a transient 404 during deploy
		// would otherwise poison browsers/CDN for a year and leave pages unstyled.
		if (response.status === 200) {
			response.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
		} else {
			response.headers.set('Cache-Control', 'no-store');
		}
	} else {
		response.headers.set('Cache-Control', 'private, max-age=30, must-revalidate');
	}
	return response;
}

export const onRequest = defineMiddleware(async (context, next) => {
	const path = context.url.pathname;
	const token = readSessionCookie(context.request.headers.get('cookie'));
	const configured = await isAuthConfigured();
	const authenticated = configured && isValidSessionToken(token);

	const finish = (response: Response) =>
		withSecurityHeaders(response, context.url, context.request);

	if (path === '/login' && authenticated) {
		return finish(context.redirect('/'));
	}

	// Before a password exists, the only way in is the setup page.
	if (!configured && !PUBLIC_PATHS.has(path) && !path.startsWith('/_astro') && !path.startsWith('/favicon')) {
		if (path.startsWith('/api/')) {
			return finish(Response.json({ error: 'Auth is not configured' }, { status: 503 }));
		}
		return finish(context.redirect('/setup'));
	}

	if (configured && path === '/setup') {
		return finish(context.redirect('/login'));
	}

	if (PUBLIC_PATHS.has(path) || path.startsWith('/_astro') || path.startsWith('/favicon')) {
		return finish(await next());
	}

	if (!authenticated) {
		if (path.startsWith('/api/')) {
			return finish(Response.json({ error: 'Unauthorized' }, { status: 401 }));
		}
		return finish(context.redirect('/login'));
	}

	context.locals.authenticated = true;
	return finish(await next());
});
