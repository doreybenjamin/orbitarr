import {
	parseCatalogListFilters,
	TALENT_LIST_DEFAULT_SORT,
	TALENT_LIST_SORT_OPTIONS,
	type CatalogListFilters,
	type CatalogSort,
} from './filters';
export { filterCatalogRows as filterPosterSource } from './filters';
import { listTalentCountries, matchesTalentCountryFilter } from './countries';
import {
	listFollowedTalent,
	listUpcomingFromFollows,
	loadTrendingCatalog,
	type CatalogPoster,
} from '../query/catalog';

export type CatalogListSource = 'upcoming' | 'trending-movies' | 'trending-series' | 'followed-talent';

export type FollowedTalentRow = Awaited<ReturnType<typeof listFollowedTalent>>[number];

export function loadCatalogListSource(source: 'followed-talent'): Promise<FollowedTalentRow[]>;
export function loadCatalogListSource(source: CatalogListSource): Promise<CatalogPoster[] | FollowedTalentRow[]>;
export async function loadCatalogListSource(source: CatalogListSource): Promise<CatalogPoster[] | FollowedTalentRow[]> {
	switch (source) {
		case 'upcoming':
			return listUpcomingFromFollows();
		case 'trending-movies':
			return loadTrendingCatalog('movie');
		case 'trending-series':
			return loadTrendingCatalog('series');
		case 'followed-talent':
			return listFollowedTalent();
	}
}

export function parseCatalogListFiltersForSource(
	source: CatalogListSource,
	searchParams: URLSearchParams,
): CatalogListFilters {
	if (source === 'trending-movies') {
		return parseCatalogListFilters(searchParams, { type: 'movie', sort: 'release-desc' });
	}
	if (source === 'trending-series') {
		return parseCatalogListFilters(searchParams, { type: 'series', sort: 'release-desc' });
	}
	return parseCatalogListFilters(searchParams, { sort: 'release-asc' });
}

export function filterFollowedTalentRows(
	rows: FollowedTalentRow[],
	query: string,
	country: string | null = null,
	sort: CatalogSort = 'name-asc',
): FollowedTalentRow[] {
	const needle = query.trim().toLowerCase();
	const filtered = rows.filter((row) => {
		if (needle && !row.talent.name.toLowerCase().includes(needle)) {
			return false;
		}
		return matchesTalentCountryFilter(row.talent.placeOfBirth, country);
	});
	return sortFollowedTalentRows(filtered, sort);
}

export function sortFollowedTalentRows(rows: FollowedTalentRow[], sort: CatalogSort): FollowedTalentRow[] {
	const copy = [...rows];
	switch (sort) {
		case 'name-desc':
			return copy.sort(
				(a, b) => b.talent.name.localeCompare(a.talent.name, 'en') || compareFollowedAt(b, a),
			);
		case 'added-desc':
			return copy.sort((a, b) => compareFollowedAt(b, a) || a.talent.name.localeCompare(b.talent.name, 'en'));
		case 'added-asc':
			return copy.sort((a, b) => compareFollowedAt(a, b) || a.talent.name.localeCompare(b.talent.name, 'en'));
		case 'name-asc':
		default:
			return copy.sort(
				(a, b) => a.talent.name.localeCompare(b.talent.name, 'en') || compareFollowedAt(a, b),
			);
	}
}

function compareFollowedAt(a: FollowedTalentRow, b: FollowedTalentRow): number {
	return a.follow.createdAt.getTime() - b.follow.createdAt.getTime();
}

export function listTalentListCountries(rows: FollowedTalentRow[]) {
	return listTalentCountries(rows);
}

export function parseTalentListQuery(searchParams: URLSearchParams): string {
	return (searchParams.get('q') ?? '').trim().slice(0, 80);
}

export function parseTalentListSort(value: string | null): CatalogSort {
	if (value && TALENT_LIST_SORT_OPTIONS.includes(value as CatalogSort)) {
		return value as CatalogSort;
	}
	return TALENT_LIST_DEFAULT_SORT;
}
