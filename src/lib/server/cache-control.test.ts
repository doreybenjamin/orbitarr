import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cacheControlFor } from './cache-control';

test('pages, redirects and API answers are never reused by the browser', () => {
	// A cached "/" → "/setup" redirect kept the first run stuck on the setup page.
	for (const [path, status] of [['/', 302], ['/', 200], ['/setup', 200], ['/api/auth/setup', 200]] as const) {
		assert.equal(cacheControlFor(path, status), 'private, no-store');
	}
});

test('built assets are cached for good, unless missing', () => {
	assert.equal(cacheControlFor('/_astro/app.abc.js', 200), 'public, max-age=31536000, immutable');
	assert.equal(cacheControlFor('/favicon.svg', 200), 'public, max-age=31536000, immutable');
	assert.equal(cacheControlFor('/_astro/app.abc.js', 404), 'no-store');
});
