import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TmdbError } from '../tmdb/client';
import { isTmdbNotFound, needsMediaDetails, needsMediaEnrichment, needsPoster } from './hydrate';

describe('media hydrate', () => {
	it('needs a poster when Arr left the TMDb path empty', () => {
		assert.equal(needsPoster({ posterPath: null }), true);
		assert.equal(needsPoster({ posterPath: '/abc.jpg' }), false);
	});

	it('skips a second TMDb details fetch once lastSyncedAt is set', () => {
		assert.equal(needsMediaDetails({ lastSyncedAt: null }), true);
		assert.equal(needsMediaDetails({ lastSyncedAt: new Date('2026-08-15T00:00:00Z') }), false);
	});

	it('re-enriches synced media missing TMDb vote_average', () => {
		const syncedAt = new Date('2026-08-15T00:00:00Z');
		assert.equal(
			needsMediaEnrichment({
				lastSyncedAt: syncedAt,
				voteAverage: null,
				originCountries: null,
				genres: ['Drama'],
				seasonCount: 1,
				type: 'movie',
			}),
			true,
		);
		assert.equal(
			needsMediaEnrichment({
				lastSyncedAt: syncedAt,
				voteAverage: 7.8,
				genres: ['Drama'],
				originCountries: ['US'],
				seasonCount: 1,
				type: 'movie',
			}),
			false,
		);
	});

	it('detects TMDb 404 errors', () => {
		assert.equal(isTmdbNotFound(new TmdbError('TMDb request failed (404)', 404)), true);
		assert.equal(isTmdbNotFound(new TmdbError('TMDb rate limited', 429)), false);
		assert.equal(isTmdbNotFound(new Error('nope')), false);
	});
});
