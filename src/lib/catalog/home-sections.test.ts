import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	buildHomeUpcomingSections,
	buildMultiTalentSectionItems,
	firstMultiTalentItemForPage,
	firstMultiTalentMissingArrUpcomingItem,
	firstMultiTalentUpcomingItem,
	splitHomeUpcomingSectionsForSuggestedTalents,
} from './home-sections';
import type { CatalogPoster } from '../query/catalog';

function row(overrides: Partial<CatalogPoster> = {}): CatalogPoster {
	return {
		hasFile: null,
		arrStatus: null,
		media: {
			id: '1',
			type: 'movie',
			tmdbId: 1,
			title: 'Alpha',
			originalTitle: null,
			releaseDate: '2026-06-01',
			firstAirDate: null,
			status: null,
			posterPath: null,
			overview: null,
			backdropPath: null,
			runtime: null,
			genres: null,
			seasonCount: null,
			episodeCount: null,
			originCountries: ['KR'],
			imdbId: null,
			tvdbId: null,
			voteAverage: null,
			lastSyncedAt: null,
			creditsSyncedAt: null,
			createdAt: new Date(),
			updatedAt: new Date(),
		},
		talentTmdbId: 42,
		talentName: 'Ben Richardson',
		...overrides,
	};
}

describe('buildHomeUpcomingSections', () => {
	it('returns empty list when no upcoming titles', () => {
		assert.deepEqual(buildHomeUpcomingSections([]), []);
	});

	it('orders main static sections before late type sections', () => {
		const upcoming = [
			row({ media: { ...row().media, id: '1', title: 'One' } }),
			row({
				media: { ...row().media, id: '2', title: 'Two', type: 'series' },
				talentTmdbId: 42,
				talentName: 'Ben Richardson',
			}),
			row({
				media: { ...row().media, id: '3', title: 'Three' },
				talentTmdbId: 99,
				talentName: 'Alice Kim',
				followedTalentCount: 3,
			}),
			row({
				media: { ...row().media, id: '4', title: 'Four' },
				talentTmdbId: 7,
				talentName: 'Bob',
				followedTalentCount: 2,
			}),
			row({
				media: { ...row().media, id: '5', title: 'Five' },
				talentTmdbId: 8,
				talentName: 'Carol',
				followedTalentCount: 2,
			}),
		];

		const sections = buildHomeUpcomingSections(upcoming);
		const ids = sections.map((section) => section.id);
		assert.deepEqual(ids.slice(0, 3), [
			'upcoming-all',
			'upcoming-multi-talent',
			'upcoming-multi-talent-missing-arr',
		]);
		assert.ok(!ids.includes('upcoming-missing-arr'));
		assert.ok(!ids.some((id) => id.startsWith('upcoming-talent-')));
		assert.ok(!ids.some((id) => id.startsWith('upcoming-country-')));
	});

	it('sorts multi-talent section by followed talent count descending', () => {
		const upcoming = [
			row({
				media: { ...row().media, id: '1', title: 'Two talents' },
				followedTalentCount: 2,
			}),
			row({
				media: { ...row().media, id: '2', title: 'Four talents' },
				followedTalentCount: 4,
			}),
			row({
				media: { ...row().media, id: '3', title: 'Three talents' },
				followedTalentCount: 3,
			}),
		];

		const multi = buildHomeUpcomingSections(upcoming).find(
			(section) => section.id === 'upcoming-multi-talent',
		);
		assert.ok(multi);
		assert.deepEqual(
			multi.items.map((item) => item.media.title),
			['Four talents', 'Three talents', 'Two talents'],
		);
	});

	it('starts multi-talent section with the top upcoming page multi-talent title', () => {
		const upcoming = [
			row({
				media: { ...row().media, id: '1', title: 'Single talent hit' },
				followedTalentCount: 1,
			}),
			row({
				media: { ...row().media, id: '2', title: 'Dune : Troisième partie', tmdbId: 2 },
				followedTalentCount: 9,
			}),
			row({
				media: { ...row().media, id: '3', title: 'Heart of the Beast', tmdbId: 3 },
				followedTalentCount: 4,
			}),
		];

		const expected = firstMultiTalentUpcomingItem(upcoming);
		const multi = buildHomeUpcomingSections(upcoming).find(
			(section) => section.id === 'upcoming-multi-talent',
		);
		assert.ok(expected);
		assert.ok(multi);
		assert.equal(multi.items[0]?.media.title, expected.media.title);
		assert.equal(multi.items[0]?.media.title, 'Dune : Troisième partie');
	});

	it('starts multi-talent missing arr section with the top /upcoming page title', () => {
		const upcoming = [
			row({
				media: { ...row().media, id: '1', title: 'Single missing', tmdbId: 1 },
				followedTalentCount: 1,
			}),
			row({
				media: { ...row().media, id: '2', title: 'Top missing multi', tmdbId: 2 },
				followedTalentCount: 6,
			}),
			row({
				media: { ...row().media, id: '3', title: 'In arr multi', tmdbId: 3 },
				followedTalentCount: 9,
				hasFile: true,
				arrStatus: 'downloadClientUnavailable',
			}),
			row({
				media: { ...row().media, id: '4', title: 'The History of Concrete', tmdbId: 4 },
				followedTalentCount: 3,
			}),
		];

		const expected = firstMultiTalentMissingArrUpcomingItem(upcoming);
		const section = buildHomeUpcomingSections(upcoming).find(
			(s) => s.id === 'upcoming-multi-talent-missing-arr',
		);
		assert.ok(expected);
		assert.ok(section);
		assert.equal(section.items[0]?.media.title, expected.media.title);
		assert.equal(section.items[0]?.media.title, 'Top missing multi');
		assert.equal(
			firstMultiTalentItemForPage(upcoming, {
				type: 'all',
				talentTmdbId: null,
				arr: 'missing',
				year: null,
				country: null,
				sort: 'followed-talents-desc',
			})?.media.title,
			'Top missing multi',
		);
	});

	it('sorts multi-talent missing arr section by followed talent count descending', () => {
		const upcoming = [
			row({
				media: { ...row().media, id: '1', title: 'Two talents' },
				followedTalentCount: 2,
			}),
			row({
				media: { ...row().media, id: '2', title: 'Five talents' },
				followedTalentCount: 5,
			}),
			row({
				media: { ...row().media, id: '3', title: 'Three talents' },
				followedTalentCount: 3,
			}),
			row({
				media: { ...row().media, id: '4', title: 'Four talents in arr' },
				followedTalentCount: 4,
				hasFile: true,
				arrStatus: 'downloadClientUnavailable',
			}),
		];

		const missingArr = buildMultiTalentSectionItems(upcoming, {
			type: 'all',
			talentTmdbId: null,
			arr: 'missing',
			year: null,
			country: null,
			sort: 'followed-talents-desc',
		});
		assert.deepEqual(
			missingArr.map((item) => item.media.title),
			['Five talents', 'Three talents', 'Two talents'],
		);
	});

	it('does not include current-year section', () => {
		const year = new Date().getFullYear();
		const upcoming = [
			row({ media: { ...row().media, id: '1', releaseDate: `${year}-06-01` } }),
			row({ media: { ...row().media, id: '2', releaseDate: `${year}-08-01` } }),
		];
		const sections = buildHomeUpcomingSections(upcoming);
		assert.ok(!sections.some((section) => section.id === `upcoming-year-${year}`));
	});

	it('does not add per-country sections on home', () => {
		const upcoming = [
			row({ media: { ...row().media, id: '1', originCountries: ['KR'] } }),
			row({ media: { ...row().media, id: '2', originCountries: ['KR'] }, talentTmdbId: 2, talentName: 'B' }),
		];
		const sections = buildHomeUpcomingSections(upcoming);
		assert.ok(!sections.some((section) => section.id === 'upcoming-country-kr'));
	});
});

describe('splitHomeUpcomingSectionsForSuggestedTalents', () => {
	it('splits before multi-talent missing arr when present', () => {
		const sections = [
			{ id: 'upcoming-all', title: 'All', href: '/upcoming', items: [] },
			{ id: 'upcoming-multi-talent', title: 'Multi', href: '/upcoming', items: [] },
			{ id: 'upcoming-multi-talent-missing-arr', title: 'Missing', href: '/upcoming', items: [] },
			{ id: 'upcoming-missing-arr', title: 'Missing all', href: '/upcoming', items: [] },
		];
		const { early, late } = splitHomeUpcomingSectionsForSuggestedTalents(sections);
		assert.deepEqual(early.map((section) => section.id), ['upcoming-all', 'upcoming-multi-talent']);
		assert.deepEqual(late.map((section) => section.id), [
			'upcoming-multi-talent-missing-arr',
			'upcoming-missing-arr',
		]);
	});
});
