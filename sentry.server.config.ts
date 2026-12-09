import * as Sentry from '@sentry/astro';

// Error reporting is off unless a DSN is configured.
Sentry.init({
	dsn: process.env.SENTRY_DSN || undefined,
	environment: import.meta.env.DEV ? 'development' : 'production',
	sendDefaultPii: false,
	tracesSampleRate: 0.1,
	ignoreErrors: ['EBUSY: resource busy or locked, watch'],
	beforeSend(event) {
		if (import.meta.env.DEV) {
			return null;
		}
		if (event.request?.headers) {
			delete event.request.headers.cookie;
			delete event.request.headers.Cookie;
			delete event.request.headers.authorization;
			delete event.request.headers.Authorization;
			delete event.request.headers['x-api-key'];
		}
		delete event.request?.cookies;
		return event;
	},
});
