import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isTrendingCacheStale, parseTmdbIdList, parseTrendingResults } from './trending';

describe('parseTrendingResults', () => {
	it('keeps valid movie rows and drops bad posters or ids', () => {
		const stubs = parseTrendingResults(
			{
				results: [
					{ id: 11, title: 'Dune', poster_path: '/dune.jpg', release_date: '2021-10-22' },
					{ id: 0, title: 'Nope' },
					{ id: 12, title: 'Heat', poster_path: 'https://evil.example/x.jpg' },
					{ name: 'Wrong shape' },
				],
			},
			'movie',
		);
		assert.equal(stubs.length, 2);
		assert.equal(stubs[0]?.tmdbId, 11);
		assert.equal(stubs[0]?.posterPath, '/dune.jpg');
		assert.equal(stubs[1]?.tmdbId, 12);
		assert.equal(stubs[1]?.posterPath, null);
	});

	it('parses postgres integer arrays whether typed or textual', () => {
		assert.deepEqual(parseTmdbIdList([11, '12', 0, -3]), [11, 12]);
		assert.deepEqual(parseTmdbIdList('{11,12,13}'), [11, 12, 13]);
		assert.deepEqual(parseTmdbIdList(null), []);
	});

	it('reads series names and air dates', () => {
		const stubs = parseTrendingResults(
			{
				results: [{ id: 1396, name: 'Breaking Bad', first_air_date: '2008-01-20', poster_path: '/bb.jpg' }],
			},
			'series',
		);
		assert.deepEqual(stubs, [
			{
				type: 'series',
				tmdbId: 1396,
				title: 'Breaking Bad',
				originalTitle: null,
				overview: null,
				posterPath: '/bb.jpg',
				backdropPath: null,
				releaseDate: null,
				firstAirDate: '2008-01-20',
				voteAverage: null,
				originCountries: null,
			},
		]);
	});
});

describe('isTrendingCacheStale', () => {
	const freshAt = new Date();

	it('marks missing or expired cache stale', () => {
		assert.equal(isTrendingCacheStale(undefined, []), true);
		assert.equal(isTrendingCacheStale(null, []), true);
		const staleAt = new Date(Date.now() - 13 * 60 * 60 * 1000);
		assert.equal(isTrendingCacheStale(staleAt, [1, 2, 3]), true);
	});

	it('expands legacy single-page cache but accepts fresh partial lists', () => {
		assert.equal(isTrendingCacheStale(freshAt, []), true);
		assert.equal(isTrendingCacheStale(freshAt, Array.from({ length: 20 }, (_, i) => i + 1)), true);
		assert.equal(isTrendingCacheStale(freshAt, Array.from({ length: 21 }, (_, i) => i + 1)), false);
		assert.equal(isTrendingCacheStale(freshAt, Array.from({ length: 84 }, (_, i) => i + 1)), false);
	});
});
