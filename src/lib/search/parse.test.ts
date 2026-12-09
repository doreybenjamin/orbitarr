import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseMovieSearchHit, parseMultiSearchHit, parseSeriesSearchHit } from './parse';
import { normalizeSearchQuery, parseSearchScope } from './service';

describe('search scope', () => {
	it('defaults to all and accepts known filters', () => {
		assert.equal(parseSearchScope(null), 'all');
		assert.equal(parseSearchScope('movie'), 'movie');
		assert.equal(parseSearchScope('series'), 'series');
		assert.equal(parseSearchScope('talent'), 'talent');
		assert.equal(parseSearchScope('invalid'), 'all');
	});

	it('normalizes long queries', () => {
		assert.equal(normalizeSearchQuery('  Parasite  '), 'Parasite');
		assert.equal(normalizeSearchQuery('x'.repeat(200)).length, 120);
	});
});

describe('search parse', () => {
	it('parses movie hits with original title and year', () => {
		const hit = parseMovieSearchHit({
			id: 496243,
			title: 'Parasite',
			original_title: '기생충',
			release_date: '2019-05-30',
			poster_path: '/abc.jpg',
			vote_average: 8.5,
		});
		assert.deepEqual(hit, {
			kind: 'movie',
			tmdbId: 496243,
			title: 'Parasite',
			originalTitle: '기생충',
			year: '2019',
			posterPath: '/abc.jpg',
			voteAverage: 8.5,
		});
	});

	it('parses series hits from multi search', () => {
		const hit = parseMultiSearchHit(
			{
				id: 66732,
				media_type: 'tv',
				name: 'Stranger Things',
				original_name: 'Stranger Things',
				first_air_date: '2016-07-15',
				poster_path: '/tv.jpg',
				vote_average: 8.6,
			},
			new Set(),
		);
		assert.equal(hit?.kind, 'series');
		assert.equal(hit && hit.kind === 'series' ? hit.title : null, 'Stranger Things');
	});

	it('parses talent hits from multi search', () => {
		const hit = parseMultiSearchHit(
			{
				id: 525,
				media_type: 'person',
				name: 'Christopher Nolan',
				known_for_department: 'Directing',
				profile_path: '/person.jpg',
				known_for: [{ title: 'Inception' }],
			},
			new Set([525]),
		);
		assert.deepEqual(hit, {
			kind: 'talent',
			tmdbId: 525,
			name: 'Christopher Nolan',
			knownForDepartment: 'Directing',
			knownForTitles: ['Inception'],
			profilePath: '/person.jpg',
			followed: true,
		});
	});

	it('drops invalid media rows', () => {
		assert.equal(parseSeriesSearchHit({ id: 0, name: '' }), null);
	});
});
