import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { tmdb } from './client';

const realFetch = globalThis.fetch;

function captureFetch(): { url?: URL; headers?: Record<string, string> } {
	const seen: { url?: URL; headers?: Record<string, string> } = {};
	globalThis.fetch = (async (input: URL | string, init?: RequestInit) => {
		seen.url = new URL(String(input));
		seen.headers = init?.headers as Record<string, string>;
		return new Response(JSON.stringify({ page: 1, results: [], total_pages: 0, total_results: 0 }), {
			status: 200,
			headers: { 'content-type': 'application/json' },
		});
	}) as typeof fetch;
	return seen;
}

describe('tmdb auth', () => {
	afterEach(() => {
		globalThis.fetch = realFetch;
		delete process.env.TMDB_ACCESS_TOKEN;
		delete process.env.TMDB_API_KEY;
	});

	it('prefers the v4 access token as a bearer header', async () => {
		process.env.TMDB_ACCESS_TOKEN = 'v4-token';
		process.env.TMDB_API_KEY = 'v3-key';
		const seen = captureFetch();
		await tmdb.searchPerson('a');
		assert.equal(seen.headers?.Authorization, 'Bearer v4-token');
		assert.equal(seen.url?.searchParams.get('api_key'), null);
	});

	it('falls back to the v3 api key in the query string', async () => {
		process.env.TMDB_API_KEY = 'v3-key';
		const seen = captureFetch();
		assert.equal(await tmdb.isConfigured(), true);
		await tmdb.searchPerson('a');
		assert.equal(seen.headers?.Authorization, undefined);
		assert.equal(seen.url?.searchParams.get('api_key'), 'v3-key');
	});
});
