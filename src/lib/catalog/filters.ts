import {
	countryLabel,
	listMediaCountries,
	matchesMediaCountryFilter,
	parseCountryCode,
} from './countries';
import {
	arrPresence,
	catalogPresence,
	excludeMassGuestAppearanceTitles,
	mediaYear,
	type ArrPresence,
} from '../format';
import type { CatalogPoster } from '../query/catalog';

export type CatalogMediaType = 'movie' | 'series' | 'all';
export type ArrFilter = 'all' | 'in-arr' | 'missing';

export type CatalogSort =
	| 'release-asc'
	| 'release-desc'
	| 'title-asc'
	| 'title-desc'
	| 'followed-talents-desc'
	| 'name-asc'
	| 'name-desc'
	| 'added-desc'
	| 'added-asc';

export type CatalogListFilters = {
	type: CatalogMediaType;
	talentTmdbId: number | null;
	arr: ArrFilter;
	year: number | null;
	country: string | null;
	sort: CatalogSort;
};

export const ARR_FILTER_LABELS: Record<ArrFilter, string> = {
	all: 'All *arr statuses',
	'in-arr': 'In *arr',
	missing: 'Missing from *arr',
};

export const ARR_FILTER_SHORT_LABELS: Record<ArrFilter, string> = {
	all: 'All',
	'in-arr': 'In *arr',
	missing: 'Missing',
};

export const ARR_FILTER_OPTIONS: ArrFilter[] = ['all', 'in-arr', 'missing'];

export const SORT_LABELS: Record<CatalogSort, string> = {
	'release-asc': 'Release ↑',
	'release-desc': 'Release ↓',
	'title-asc': 'Title A–Z',
	'title-desc': 'Title Z–A',
	'followed-talents-desc': 'Followed people ↓',
	'name-asc': 'Name A–Z',
	'name-desc': 'Name Z–A',
	'added-desc': 'Recently added',
	'added-asc': 'Oldest added',
};

export const TALENT_LIST_SORT_OPTIONS: CatalogSort[] = [
	'added-desc',
	'name-asc',
	'name-desc',
	'added-asc',
];

export const TALENT_LIST_DEFAULT_SORT: CatalogSort = 'name-asc';

export const UPCOMING_SORT_OPTIONS: CatalogSort[] = [
	'release-asc',
	'release-desc',
	'followed-talents-desc',
	'title-asc',
	'title-desc',
];

/** Default filmography sort on `/talent/[tmdbId]` (newest releases first). */
export const TALENT_FILMOGRAPHY_DEFAULT_SORT: CatalogSort = 'release-desc';

const VALID_ARR = new Set<ArrFilter>(Object.keys(ARR_FILTER_LABELS) as ArrFilter[]);
const VALID_SORT = new Set<CatalogSort>(Object.keys(SORT_LABELS) as CatalogSort[]);

export function parseCatalogMediaType(value: string | null, fallback: CatalogMediaType = 'all'): CatalogMediaType {
	if (value === 'movie' || value === 'series' || value === 'all') {
		return value;
	}
	return fallback;
}

export function parseArrFilter(value: string | null): ArrFilter {
	if (!value) {
		return 'all';
	}
	if (value === 'in-arr' || value === 'present' || value === 'prepared') {
		return 'in-arr';
	}
	if (value === 'missing' || value === 'not-in-arr' || value === 'absent') {
		return 'missing';
	}
	if (VALID_ARR.has(value as ArrFilter)) {
		return value as ArrFilter;
	}
	return 'all';
}

export function parseCatalogSort(value: string | null, fallback: CatalogSort = 'release-asc'): CatalogSort {
	if (value && VALID_SORT.has(value as CatalogSort)) {
		return value as CatalogSort;
	}
	return fallback;
}

export function parseCatalogYear(value: string | null): number | null {
	if (!value) {
		return null;
	}
	const year = Number.parseInt(value, 10);
	if (!Number.isInteger(year) || year < 1888 || year > 2100) {
		return null;
	}
	return year;
}

const MAX_GENRE_FILTER = 8;
const GENRE_LABEL_MAX_LENGTH = 48;

export function parseCatalogGenres(searchParams: URLSearchParams): string[] {
	const raw = searchParams.getAll('genre');
	const seen = new Set<string>();
	const genres: string[] = [];
	for (const value of raw) {
		for (const part of value.split(',')) {
			const label = part.trim();
			if (!label || label.length > GENRE_LABEL_MAX_LENGTH) {
				continue;
			}
			const key = label.toLowerCase();
			if (seen.has(key)) {
				continue;
			}
			seen.add(key);
			genres.push(label);
			if (genres.length >= MAX_GENRE_FILTER) {
				return genres;
			}
		}
	}
	return genres;
}

export function resolveCatalogGenres(
	requested: string[],
	available: string[],
): string[] {
	if (requested.length === 0 || available.length === 0) {
		return [];
	}
	const byKey = new Map(available.map((genre) => [genre.toLowerCase(), genre]));
	const resolved: string[] = [];
	for (const genre of requested) {
		const match = byKey.get(genre.toLowerCase());
		if (match && !resolved.includes(match)) {
			resolved.push(match);
		}
	}
	return resolved;
}

export function describeCatalogGenres(genres: string[]): string {
	if (genres.length === 0) {
		return 'All';
	}
	if (genres.length === 1) {
		return genres[0]!;
	}
	if (genres.length === 2) {
		return genres.join(', ');
	}
	return `${genres.length} genres`;
}

export function parseTalentTmdbId(value: string | null): number | null {
	if (!value) {
		return null;
	}
	const id = Number.parseInt(value, 10);
	if (!Number.isInteger(id) || id <= 0) {
		return null;
	}
	return id;
}

export function parseCatalogListFilters(
	searchParams: URLSearchParams,
	defaults: Partial<CatalogListFilters> = {},
): CatalogListFilters {
	return {
		type: parseCatalogMediaType(searchParams.get('type'), defaults.type ?? 'all'),
		talentTmdbId: parseTalentTmdbId(searchParams.get('talent')),
		arr: parseArrFilter(searchParams.get('arr')),
		year: parseCatalogYear(searchParams.get('year')),
		country: parseCountryCode(searchParams.get('country')),
		sort: parseCatalogSort(searchParams.get('sort'), defaults.sort ?? 'release-asc'),
	};
}

export function catalogPresenceForRow(row: CatalogPoster): ArrPresence {
	if (row.media) {
		return catalogPresence({
			hasFile: row.hasFile,
			arrStatus: row.arrStatus,
			media: row.media,
		});
	}
	return arrPresence(row);
}

export function matchesArrFilter(row: CatalogPoster, filter: ArrFilter): boolean {
	if (filter === 'all') {
		return true;
	}
	const presence = catalogPresenceForRow(row);
	if (filter === 'in-arr') {
		return presence === 'Present' || presence === 'Prepared';
	}
	return presence === 'Missing' || presence === 'Upcoming';
}

function releaseKey(row: CatalogPoster): string {
	return row.media.releaseDate ?? row.media.firstAirDate ?? '9999-12-31';
}

export function sortCatalogRows(rows: CatalogPoster[], sort: CatalogSort): CatalogPoster[] {
	const copy = [...rows];
	switch (sort) {
		case 'release-asc':
			return copy.sort((a, b) => releaseKey(a).localeCompare(releaseKey(b)) || a.media.title.localeCompare(b.media.title));
		case 'release-desc':
			return copy.sort((a, b) => releaseKey(b).localeCompare(releaseKey(a)) || a.media.title.localeCompare(b.media.title));
		case 'title-asc':
			return copy.sort((a, b) => a.media.title.localeCompare(b.media.title, 'en'));
		case 'title-desc':
			return copy.sort((a, b) => b.media.title.localeCompare(a.media.title, 'en'));
		case 'followed-talents-desc':
			return copy.sort(
				(a, b) =>
					(b.followedTalentCount ?? 1) - (a.followedTalentCount ?? 1) ||
					releaseKey(a).localeCompare(releaseKey(b)) ||
					a.media.title.localeCompare(b.media.title),
			);
		default:
			return copy;
	}
}

export function filterCatalogRows(rows: CatalogPoster[], filters: CatalogListFilters): CatalogPoster[] {
	const filtered = rows.filter((row) => {
		if (filters.type !== 'all' && row.media.type !== filters.type) {
			return false;
		}
		if (filters.talentTmdbId != null && row.talentTmdbId !== filters.talentTmdbId) {
			return false;
		}
		if (filters.year != null && mediaYear(row.media) !== String(filters.year)) {
			return false;
		}
		if (!matchesMediaCountryFilter(row.media.originCountries, filters.country)) {
			return false;
		}
		return matchesArrFilter(row, filters.arr);
	});
	const withoutMassGuest = excludeMassGuestAppearanceTitles(filtered);
	return sortCatalogRows(withoutMassGuest, filters.sort);
}

export function listCatalogCountries(rows: CatalogPoster[]) {
	return listMediaCountries(rows);
}

export function listCatalogYears(rows: CatalogPoster[], limit = 8): number[] {
	const years = new Set<number>();
	for (const row of rows) {
		const year = Number.parseInt(mediaYear(row.media), 10);
		if (Number.isInteger(year) && year >= 1888) {
			years.add(year);
		}
	}
	return [...years].sort((a, b) => b - a).slice(0, limit);
}

export function listCatalogTalents(rows: CatalogPoster[]): Array<{ tmdbId: number; name: string }> {
	const map = new Map<number, string>();
	for (const row of rows) {
		if (row.talentTmdbId != null && row.talentName) {
			map.set(row.talentTmdbId, row.talentName);
		}
	}
	return [...map.entries()]
		.map(([tmdbId, name]) => ({ tmdbId, name }))
		.sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

export const FILTER_TAB_THRESHOLD = 8;

export function preferFilterSelect(optionCount: number): boolean {
	return optionCount > FILTER_TAB_THRESHOLD;
}

export type CatalogFilterField = 'type' | 'talent' | 'arr' | 'year' | 'country' | 'sort';

export function catalogFilterFormEntries(
	filters: CatalogListFilters,
	omit: Partial<Record<CatalogFilterField, true>> = {},
): Array<{ name: string; value: string }> {
	const entries: Array<{ name: string; value: string }> = [];
	if (!omit.type && filters.type !== 'all') {
		entries.push({ name: 'type', value: filters.type });
	}
	if (!omit.talent && filters.talentTmdbId != null) {
		entries.push({ name: 'talent', value: String(filters.talentTmdbId) });
	}
	if (!omit.arr && filters.arr !== 'all') {
		entries.push({ name: 'arr', value: filters.arr });
	}
	if (!omit.year && filters.year != null) {
		entries.push({ name: 'year', value: String(filters.year) });
	}
	if (!omit.country && filters.country != null) {
		entries.push({ name: 'country', value: filters.country });
	}
	if (!omit.sort && filters.sort !== 'release-asc') {
		entries.push({ name: 'sort', value: filters.sort });
	}
	return entries;
}

export function catalogFilterSearchQuery(
	filters: CatalogListFilters,
	extra: Record<string, string> = {},
): string {
	const params = new URLSearchParams();
	if (filters.type !== 'all') {
		params.set('type', filters.type);
	}
	if (filters.talentTmdbId != null) {
		params.set('talent', String(filters.talentTmdbId));
	}
	if (filters.arr !== 'all') {
		params.set('arr', filters.arr);
	}
	if (filters.year != null) {
		params.set('year', String(filters.year));
	}
	if (filters.country != null) {
		params.set('country', filters.country);
	}
	if (filters.sort !== 'release-asc') {
		params.set('sort', filters.sort);
	}
	for (const [key, value] of Object.entries(extra)) {
		if (value.trim()) {
			params.set(key, value.trim());
		}
	}
	return params.toString();
}

export function catalogFilterHref(
	basePath: string,
	current: CatalogListFilters,
	patch: Partial<CatalogListFilters> = {},
	page?: number | null,
	defaultSort: CatalogSort = 'release-asc',
): string {
	const next: CatalogListFilters = { ...current, ...patch };
	const params = new URLSearchParams();
	if (next.type !== 'all') {
		params.set('type', next.type);
	}
	if (next.talentTmdbId != null) {
		params.set('talent', String(next.talentTmdbId));
	}
	if (next.arr !== 'all') {
		params.set('arr', next.arr);
	}
	if (next.year != null) {
		params.set('year', String(next.year));
	}
	if (next.country != null) {
		params.set('country', next.country);
	}
	if (next.sort !== defaultSort) {
		params.set('sort', next.sort);
	}
	if (page != null && page > 1) {
		params.set('page', String(page));
	}
	const query = params.toString();
	return query ? `${basePath}?${query}` : basePath;
}

export function arrFilterClass(filter: ArrFilter): string {
	switch (filter) {
		case 'in-arr':
			return 'filter-tab-arr-in';
		case 'missing':
			return 'filter-tab-arr-missing';
		default:
			return 'filter-tab-type-all';
	}
}

export function countActiveCatalogFilters(
	filters: CatalogListFilters,
	options: {
		showType?: boolean;
		showTalent?: boolean;
		showArr?: boolean;
		showYear?: boolean;
		showCountry?: boolean;
		showGenre?: boolean;
		showSort?: boolean;
		searchValue?: string;
		selectedGenres?: string[];
		defaultSort?: CatalogSort;
	} = {},
): number {
	const defaultSort = options.defaultSort ?? 'release-asc';
	let count = 0;
	if (options.showType && filters.type !== 'all') {
		count += 1;
	}
	if (options.showTalent && filters.talentTmdbId != null) {
		count += 1;
	}
	if (options.showArr && filters.arr !== 'all') {
		count += 1;
	}
	if (options.showYear && filters.year != null) {
		count += 1;
	}
	if (options.showCountry && filters.country != null) {
		count += 1;
	}
	if (options.showGenre && (options.selectedGenres?.length ?? 0) > 0) {
		count += 1;
	}
	if (options.showSort && filters.sort !== defaultSort) {
		count += 1;
	}
	if (options.searchValue?.trim()) {
		count += 1;
	}
	return count;
}

export function describeActiveCatalogFilters(
	filters: CatalogListFilters,
	options: {
		showType?: boolean;
		showTalent?: boolean;
		showArr?: boolean;
		showYear?: boolean;
		showCountry?: boolean;
		showGenre?: boolean;
		showSort?: boolean;
		searchValue?: string;
		talentName?: string | null;
		roleLabel?: string | null;
		selectedGenres?: string[];
		defaultSort?: CatalogSort;
	} = {},
): string {
	const defaultSort = options.defaultSort ?? 'release-asc';
	const parts: string[] = [];
	if (options.showType && filters.type !== 'all') {
		parts.push(filters.type === 'movie' ? 'Movies' : 'Series');
	}
	if (options.showTalent && filters.talentTmdbId != null) {
		parts.push(options.talentName ?? 'Talent');
	}
	if (options.showArr && filters.arr !== 'all') {
		parts.push(ARR_FILTER_SHORT_LABELS[filters.arr]);
	}
	if (options.showYear && filters.year != null) {
		parts.push(String(filters.year));
	}
	if (options.showCountry && filters.country != null) {
		parts.push(countryLabel(filters.country));
	}
	if (options.showGenre && (options.selectedGenres?.length ?? 0) > 0) {
		parts.push(describeCatalogGenres(options.selectedGenres ?? []));
	}
	if (options.showSort && filters.sort !== defaultSort) {
		parts.push(SORT_LABELS[filters.sort]);
	}
	if (options.roleLabel) {
		parts.push(options.roleLabel);
	}
	if (options.searchValue?.trim()) {
		parts.push(`“${options.searchValue.trim()}”`);
	}
	return parts.length > 0 ? parts.join(' · ') : 'Refine the list';
}

export function resolveTalentTmdbIdFromSearch(
	talents: Array<{ tmdbId: number; name: string }>,
	query: string,
): number | null {
	const needle = query.trim().toLowerCase();
	if (!needle) {
		return null;
	}
	const exact = talents.find((talent) => talent.name.toLowerCase() === needle);
	if (exact) {
		return exact.tmdbId;
	}
	const partial = filterTalentsByQuery(talents, query);
	return partial.length === 1 ? partial[0]!.tmdbId : null;
}

export function filterTalentsByQuery(
	talents: Array<{ tmdbId: number; name: string }>,
	query: string,
): Array<{ tmdbId: number; name: string }> {
	const needle = query.trim().toLowerCase();
	if (!needle) {
		return talents;
	}
	return talents.filter((talent) => talent.name.toLowerCase().includes(needle));
}
