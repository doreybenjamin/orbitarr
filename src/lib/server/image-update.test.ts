import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ImageUpdateCheck, newerRelease } from './image-update';

const HOUR = 3_600_000;

/** A registry that signs anyone in and lists the given pages of tags. */
function registry(...pages: string[][]) {
	const calls: { url: URL; authorization: string | null }[] = [];
	const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
		const url = new URL(String(input));
		calls.push({ url, authorization: new Headers(init?.headers).get('Authorization') });
		if (url.pathname === '/token') return Response.json({ token: 'bearer-example' });
		const page = Number(url.searchParams.get('page') ?? 0);
		const headers: HeadersInit =
			page + 1 < pages.length ? { Link: `</v2/doreybenjamin/orbitarr/tags/list?page=${page + 1}>; rel="next"` } : {};
		return Response.json({ tags: pages[page] }, { headers });
	}) as typeof fetch;
	return { fetchImpl, calls };
}

function check(fetchImpl: typeof fetch) {
	const clock = { at: 0 };
	const failures: string[] = [];
	const updates = new ImageUpdateCheck({
		currentVersion: '0.1.0',
		now: () => clock.at,
		fetchImpl,
		onFailure: (message) => failures.push(message),
	});
	return { updates, clock, failures };
}

describe('newerRelease', () => {
	it('gives the highest published version above the current one, compared as numbers', () => {
		assert.equal(newerRelease('0.9.0', ['v0.9.0', 'v0.10.0', 'v0.9.5', 'latest']), '0.10.0');
	});

	it('gives nothing when the current version is the newest, or ahead of the registry', () => {
		assert.equal(newerRelease('0.2.0', ['v0.1.0', 'v0.2.0']), null);
		assert.equal(newerRelease('0.3.0', ['v0.2.0']), null);
		assert.equal(newerRelease('0.1.0', []), null);
	});

	it('ignores pre-releases and tags that are not versions', () => {
		assert.equal(newerRelease('0.1.0', ['v0.2.0-rc.1', 'sha-abc', '9.9.9', 'v1']), null);
	});

	it('offers the final version to a pre-release of it', () => {
		assert.equal(newerRelease('0.2.0-rc.1', ['v0.2.0']), '0.2.0');
	});
});

describe('ImageUpdateCheck', () => {
	it('signs in without any credential and reads every page of tags', async () => {
		const { fetchImpl, calls } = registry(['v0.1.0'], ['v0.2.0']);
		const { updates } = check(fetchImpl);
		await updates.tick();
		assert.equal(updates.newer(), '0.2.0');
		assert.deepEqual(calls.map((call) => call.url.origin), Array(3).fill('https://ghcr.io'));
		assert.deepEqual(calls.map((call) => call.authorization), [null, 'Bearer bearer-example', 'Bearer bearer-example']);
	});

	it('asks at most once every six hours', async () => {
		const { fetchImpl, calls } = registry(['v0.2.0']);
		const { updates, clock } = check(fetchImpl);
		await Promise.all([updates.tick(), updates.tick()]);
		clock.at = 5 * HOUR;
		await updates.tick();
		assert.equal(calls.length, 2);
		clock.at = 6 * HOUR;
		await updates.tick();
		assert.equal(calls.length, 4);
	});

	it('keeps the last answer when the registry fails', async () => {
		let fail = false;
		const { fetchImpl } = registry(['v0.2.0']);
		const { updates, clock, failures } = check((async (input, init) =>
			fail ? new Response('', { status: 503 }) : fetchImpl(input, init)) as typeof fetch);
		await updates.tick();
		fail = true;
		clock.at = 6 * HOUR;
		await updates.tick();
		assert.equal(updates.newer(), '0.2.0');
		assert.deepEqual(failures, ['Update check failed (HTTP 503).']);
	});

	it('asks again after five minutes when the last question failed', async () => {
		let fail = true;
		const { fetchImpl } = registry(['v0.2.0']);
		const { updates, clock } = check((async (input, init) =>
			fail ? new Response('', { status: 503 }) : fetchImpl(input, init)) as typeof fetch);
		await updates.tick();
		fail = false;
		clock.at = HOUR / 12 - 1;
		await updates.tick();
		assert.equal(updates.newer(), null);
		clock.at = HOUR / 12;
		await updates.tick();
		assert.equal(updates.newer(), '0.2.0');
	});

	it('says why the registry could not be reached, and nothing else of the error', async () => {
		const errors = [
			new TypeError('fetch failed', { cause: Object.assign(new Error('secret detail'), { code: 'ENOTFOUND' }) }),
			new DOMException('secret detail', 'TimeoutError'),
		];
		for (const error of errors) {
			const { updates, failures } = check((async () => {
				throw error;
			}) as typeof fetch);
			await updates.tick();
			assert.doesNotMatch(failures[0], /secret/);
			assert.match(failures[0], /^Update check failed \((ENOTFOUND|TimeoutError)\)\.$/);
		}
	});
});
