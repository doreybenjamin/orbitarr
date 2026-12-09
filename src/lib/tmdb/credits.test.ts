import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseCombinedCredits, selectTitleCredits } from './credits';

describe('parseCombinedCredits', () => {
	it('keeps valid movie cast and tv crew, drops invalid rows', () => {
		const credits = parseCombinedCredits({
			cast: [
				{ id: 11, media_type: 'movie', title: 'Heat', character: 'Neil' },
				{ id: 'nope', media_type: 'movie', title: 'Bad' },
			],
			crew: [{ id: 22, media_type: 'tv', name: 'The Bear', job: 'Director', department: 'Directing' }],
		});
		assert.equal(credits.length, 2);
		assert.equal(credits[0]?.tmdbId, 11);
		assert.equal(credits[0]?.mediaType, 'movie');
		assert.equal(credits[0]?.character, 'Neil');
		assert.equal(credits[1]?.mediaType, 'series');
		assert.equal(credits[1]?.job, 'Director');
	});

	it('parses vote average from combined credits', () => {
		const credits = parseCombinedCredits({
			cast: [{ id: 1, media_type: 'movie', title: 'Heat', vote_average: 7.6 }],
		});
		assert.equal(credits[0]?.voteAverage, 7.6);
	});

	it('stores TMDb poster paths and ignores other image URLs', () => {
		const credits = parseCombinedCredits({
			cast: [
				{ id: 1, media_type: 'movie', title: 'Heat', poster_path: '/abc.jpg' },
				{
					id: 2,
					media_type: 'tv',
					name: 'The Bear',
					poster_path: 'https://artworks.thetvdb.com/banners/x.jpg',
				},
			],
			crew: [],
		});
		assert.equal(credits[0]?.posterPath, '/abc.jpg');
		assert.equal(credits[1]?.posterPath, null);
	});

	it('tolerates missing cast or crew arrays', () => {
		assert.equal(parseCombinedCredits({}).length, 0);
		assert.equal(
			parseCombinedCredits({
				cast: [{ id: 9, media_type: 'movie', title: 'Heat' }],
			}).length,
			1,
		);
	});
});

describe('selectTitleCredits', () => {
	it('keeps key title-page crew and drops generic producers', () => {
		const credits = selectTitleCredits(
			{
				cast: [
					{ id: 1, name: 'Actor One', character: 'Paul', order: 0, profile_path: '/a.jpg' },
					{ id: 2, name: 'Actor Two', character: 'Chani', order: 1 },
				],
				crew: [
					{ id: 3, name: 'Denis', job: 'Director', department: 'Directing' },
					{ id: 4, name: 'Generic', job: 'Producer', department: 'Production' },
					{ id: 5, name: 'Greig', job: 'Director of Photography', department: 'Camera' },
				],
			},
			[{ id: 6, name: 'Creator Person', profile_path: '/c.jpg' }],
		);
		assert.equal(
			credits.some((row) => row.job === 'Producer'),
			false,
		);
		assert.equal(
			credits.some((row) => row.job === 'Director'),
			true,
		);
		assert.equal(
			credits.some((row) => row.job === 'Creator' && row.name === 'Creator Person'),
			true,
		);
		assert.equal(credits.filter((row) => row.creditType === 'cast').length, 2);
	});

	it('keeps director even when many editors precede them in TMDb crew order', () => {
		const editors = Array.from({ length: 30 }, (_, index) => ({
			id: 1000 + index,
			name: `Editor ${index}`,
			job: 'Editor',
			department: 'Editing',
		}));
		const credits = selectTitleCredits(
			{
				cast: [],
				crew: [
					...editors,
					{ id: 42, name: 'Joseph Kosinski', job: 'Director', department: 'Directing' },
				],
			},
			[],
		);
		assert.equal(
			credits.some((row) => row.job === 'Director' && row.name === 'Joseph Kosinski'),
			true,
		);
		assert.equal(credits.filter((row) => row.job === 'Editor').length, 8);
	});
});
