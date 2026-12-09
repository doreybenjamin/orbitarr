import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	catalogFilterFormEntries,
	catalogFilterHref,
	catalogFilterSearchQuery,
	countActiveCatalogFilters,
	describeActiveCatalogFilters,
	filterCatalogRows,
	filterTalentsByQuery,
	matchesArrFilter,
	parseArrFilter,
	parseCatalogGenres,
	parseCatalogListFilters,
	resolveCatalogGenres,
	resolveTalentTmdbIdFromSearch,
	sortCatalogRows,
	describeCatalogGenres,
} from './filters';
import type { CatalogPoster } from '../query/catalog';

function row(overrides: Partial<CatalogPoster>): CatalogPoster {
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
			originCountries: null,
			imdbId: null,
			tvdbId: null,
			voteAverage: null,
			lastSyncedAt: null,
			creditsSyncedAt: null,
			createdAt: new Date(),
			updatedAt: new Date(),
		},
		...overrides,
	};
}

const movie2026 = row({
	talentTmdbId: 42,
	talentName: 'Alice',
});

const seriesPresent = row({
	media: {
		...movie2026.media,
		id: '2',
		type: 'series',
		tmdbId: 2,
		title: 'Beta',
		releaseDate: null,
		firstAirDate: '2024-01-01',
	},
	hasFile: true,
	arrStatus: 'continuing',
	talentTmdbId: 99,
	talentName: 'Bob',
});

describe('catalog list filters', () => {
	it('parses known query params', () => {
		const filters = parseCatalogListFilters(
			new URLSearchParams('type=series&talent=42&arr=in-arr&year=2026&sort=title-asc'),
		);
		assert.deepEqual(filters, {
			type: 'series',
			talentTmdbId: 42,
			arr: 'in-arr',
			year: 2026,
			country: null,
			sort: 'title-asc',
		});
	});

	it('normalizes legacy arr params to in-arr or absent', () => {
		assert.equal(parseArrFilter('present'), 'in-arr');
		assert.equal(parseArrFilter('not-in-arr'), 'missing');
		assert.equal(parseArrFilter(null), 'all');
	});

	it('filters by talent, type, year and arr presence', () => {
		const filtered = filterCatalogRows([movie2026, seriesPresent], {
			type: 'movie',
			talentTmdbId: 42,
			arr: 'missing',
			year: 2026,
			country: null,
			sort: 'release-asc',
		});
		assert.deepEqual(filtered, [movie2026]);
		assert.equal(matchesArrFilter(seriesPresent, 'in-arr'), true);
		assert.equal(matchesArrFilter(movie2026, 'in-arr'), false);
	});

	it('filters by origin country', () => {
		const usMovie = row({ media: { ...movie2026.media, originCountries: ['US'] } });
		const frMovie = row({ media: { ...movie2026.media, id: '3', tmdbId: 3, originCountries: ['FR'] } });
		const filtered = filterCatalogRows([usMovie, frMovie], {
			type: 'all',
			talentTmdbId: null,
			arr: 'all',
			year: null,
			country: 'FR',
			sort: 'release-asc',
		});
		assert.deepEqual(filtered, [frMovie]);
	});

	it('sorts by followed talent count descending', () => {
		const oneTalent = row({ followedTalentCount: 1 });
		const threeTalents = row({
			media: { ...movie2026.media, id: '3', tmdbId: 3, title: 'Crowded' },
			followedTalentCount: 3,
		});
		const sorted = sortCatalogRows([oneTalent, threeTalents], 'followed-talents-desc');
		assert.equal(sorted[0]?.media.title, 'Crowded');
		assert.equal(sorted[1]?.media.title, 'Alpha');
	});

	it('sorts by release date descending', () => {
		const sorted = sortCatalogRows([movie2026, seriesPresent], 'release-desc');
		assert.equal(sorted[0]?.media.title, 'Alpha');
		assert.equal(sorted[1]?.media.title, 'Beta');
	});

	it('builds filter links without default params', () => {
		assert.equal(
			catalogFilterHref('/upcoming', parseCatalogListFilters(new URLSearchParams()), { arr: 'in-arr' }),
			'/upcoming?arr=in-arr',
		);
		assert.equal(
			catalogFilterHref('/upcoming', parseCatalogListFilters(new URLSearchParams('arr=in-arr')), {}, 2),
			'/upcoming?arr=in-arr&page=2',
		);
	});

	it('builds query strings for catalog load-more requests', () => {
		assert.equal(
			catalogFilterSearchQuery({
				type: 'all',
				talentTmdbId: null,
				arr: 'all',
				year: null,
				country: null,
				sort: 'release-asc',
			}),
			'',
		);
		assert.equal(
			catalogFilterSearchQuery(
				{
					type: 'movie',
					talentTmdbId: 42,
					arr: 'missing',
					year: 2026,
					country: 'FR',
					sort: 'release-desc',
				},
				{ q: 'nolan' },
			),
			'type=movie&talent=42&arr=missing&year=2026&country=FR&sort=release-desc&q=nolan',
		);
	});

	it('counts active filters for panel summary', () => {
		assert.equal(
			countActiveCatalogFilters(
				{
					type: 'movie',
					talentTmdbId: 42,
					arr: 'in-arr',
					year: 2026,
					country: null,
					sort: 'title-desc',
				},
				{ showType: true, showTalent: true, showArr: true, showYear: true, showSort: true },
			),
			5,
		);
		assert.equal(
			countActiveCatalogFilters(
				{ type: 'all', talentTmdbId: null, arr: 'all', year: null, country: null, sort: 'release-asc' },
				{ searchValue: 'nolan' },
			),
			1,
		);
	});

	it('describes active filters for collapsed summary', () => {
		assert.equal(
			describeActiveCatalogFilters(
				{ type: 'all', talentTmdbId: 42, arr: 'missing', year: null, country: null, sort: 'release-asc' },
				{ showTalent: true, showArr: true, talentName: 'Alice' },
			),
			'Alice · Missing',
		);
		assert.equal(
			describeActiveCatalogFilters(
				{ type: 'all', talentTmdbId: null, arr: 'all', year: null, country: null, sort: 'release-asc' },
				{},
			),
			'Refine the list',
		);
	});

	it('resolves talent search to a unique tmdb id', () => {
		const talents = [
			{ tmdbId: 1, name: 'Alice' },
			{ tmdbId: 2, name: 'Bob' },
		];
		assert.equal(resolveTalentTmdbIdFromSearch(talents, 'Alice'), 1);
		assert.equal(resolveTalentTmdbIdFromSearch(talents, 'ali'), 1);
		assert.equal(resolveTalentTmdbIdFromSearch(talents, ''), null);
	});

	it('filters talents by partial name', () => {
		const talents = [
			{ tmdbId: 1, name: 'Alice Anderson' },
			{ tmdbId: 2, name: 'Bob' },
			{ tmdbId: 3, name: 'Alicia Keys' },
		];
		assert.deepEqual(filterTalentsByQuery(talents, ''), talents);
		assert.deepEqual(filterTalentsByQuery(talents, 'ali').map((row) => row.tmdbId), [1, 3]);
		assert.deepEqual(filterTalentsByQuery(talents, 'bob').map((row) => row.tmdbId), [2]);
	});

	it('parses genre query params', () => {
		assert.deepEqual(
			parseCatalogGenres(new URLSearchParams('genre=Documentaire&genre=Action,Com%C3%A9die')),
			['Documentaire', 'Action', 'Comédie'],
		);
		assert.deepEqual(parseCatalogGenres(new URLSearchParams()), []);
	});

	it('resolves requested genres against available labels', () => {
		const available = ['Documentaire', 'Action', 'Comédie'];
		assert.deepEqual(resolveCatalogGenres(['documentaire', 'Horreur'], available), ['Documentaire']);
		assert.deepEqual(resolveCatalogGenres([], available), []);
	});

	it('describes selected genres for filter summary', () => {
		assert.equal(describeCatalogGenres([]), 'All');
		assert.equal(describeCatalogGenres(['Documentaire']), 'Documentaire');
		assert.equal(describeCatalogGenres(['Action', 'Comédie']), 'Action, Comédie');
		assert.equal(describeCatalogGenres(['A', 'B', 'C']), '3 genres');
	});

	it('builds hidden form fields while omitting the active control', () => {
		assert.deepEqual(
			catalogFilterFormEntries(
				{
					type: 'movie',
					talentTmdbId: 42,
					arr: 'in-arr',
					year: 2026,
					country: null,
					sort: 'title-asc',
				},
				{ talent: true },
			),
			[
				{ name: 'type', value: 'movie' },
				{ name: 'arr', value: 'in-arr' },
				{ name: 'year', value: '2026' },
				{ name: 'sort', value: 'title-asc' },
			],
		);
	});
});
