import {
	catalogFilterHref,
	filterCatalogRows,
	type CatalogListFilters,
} from './filters';
import type { CatalogPoster } from '../query/catalog';

const UPCOMING_BASE = '/upcoming';
const MIN_SECTION_ITEMS = 2;
const MAX_SECTIONS = 8;

const BASE_FILTERS: CatalogListFilters = {
	type: 'all',
	talentTmdbId: null,
	arr: 'all',
	year: null,
	country: null,
	sort: 'release-asc',
};

export type HomeUpcomingSection = {
	id: string;
	title: string;
	href: string;
	items: CatalogPoster[];
};

type StaticSectionDef = {
	id: string;
	title: string;
	filters: CatalogListFilters;
	predicate?: (row: CatalogPoster) => boolean;
	minItems?: number;
};

const STATIC_SECTIONS = {
	all: {
		id: 'upcoming-all',
		title: 'Upcoming from followed talent',
		filters: BASE_FILTERS,
		minItems: 1,
	},
	multiTalent: {
		id: 'upcoming-multi-talent',
		title: 'Upcoming — several followed people',
		filters: { ...BASE_FILTERS, sort: 'followed-talents-desc' },
		predicate: (row: CatalogPoster) => (row.followedTalentCount ?? 1) >= 2,
	},
	multiTalentMissingArr: {
		id: 'upcoming-multi-talent-missing-arr',
		title: 'Upcoming — several followed people, missing from *arr',
		filters: { ...BASE_FILTERS, arr: 'missing', sort: 'followed-talents-desc' },
		predicate: (row: CatalogPoster) => (row.followedTalentCount ?? 1) >= 2,
	},
	movies: {
		id: 'upcoming-movies',
		title: 'Upcoming movies',
		filters: { ...BASE_FILTERS, type: 'movie' },
	},
	series: {
		id: 'upcoming-series',
		title: 'Upcoming series',
		filters: { ...BASE_FILTERS, type: 'series' },
	},
	inArr: {
		id: 'upcoming-in-arr',
		title: 'Upcoming — already in *arr',
		filters: { ...BASE_FILTERS, arr: 'in-arr' },
	},
} satisfies Record<string, StaticSectionDef>;

const LATE_STATIC_SECTIONS: StaticSectionDef[] = [
	STATIC_SECTIONS.movies,
	STATIC_SECTIONS.series,
	STATIC_SECTIONS.inArr,
];

function sectionHref(filters: CatalogListFilters): string {
	return catalogFilterHref(UPCOMING_BASE, filters);
}

/** First multi-talent title for a /upcoming page matching the section filters. */
export function firstMultiTalentItemForPage(
	upcoming: CatalogPoster[],
	filters: CatalogListFilters,
): CatalogPoster | null {
	const pageOrder = filterCatalogRows(upcoming, { ...filters, sort: 'followed-talents-desc' });
	return pageOrder.find((row) => (row.followedTalentCount ?? 1) >= 2) ?? null;
}

/** First title on /upcoming?sort=followed-talents-desc with multiple followed talents. */
export function firstMultiTalentUpcomingItem(upcoming: CatalogPoster[]): CatalogPoster | null {
	return firstMultiTalentItemForPage(upcoming, BASE_FILTERS);
}

/** First title on /upcoming?arr=missing&sort=followed-talents-desc with multiple followed talents. */
export function firstMultiTalentMissingArrUpcomingItem(upcoming: CatalogPoster[]): CatalogPoster | null {
	return firstMultiTalentItemForPage(upcoming, { ...BASE_FILTERS, arr: 'missing' });
}

const SUGGESTED_TALENTS_INSERT_BEFORE = 'upcoming-multi-talent-missing-arr';
const SUGGESTED_TALENTS_INSERT_AFTER = 'upcoming-multi-talent';

/** Split upcoming home sections so suggested talents render before missing-arr multi-talent. */
export function splitHomeUpcomingSectionsForSuggestedTalents(
	sections: HomeUpcomingSection[],
): { early: HomeUpcomingSection[]; late: HomeUpcomingSection[] } {
	const missingArrIndex = sections.findIndex((section) => section.id === SUGGESTED_TALENTS_INSERT_BEFORE);
	if (missingArrIndex >= 0) {
		return {
			early: sections.slice(0, missingArrIndex),
			late: sections.slice(missingArrIndex),
		};
	}
	const multiIndex = sections.findIndex((section) => section.id === SUGGESTED_TALENTS_INSERT_AFTER);
	if (multiIndex >= 0) {
		return {
			early: sections.slice(0, multiIndex + 1),
			late: sections.slice(multiIndex + 1),
		};
	}
	return { early: sections, late: [] };
}

/** Titles followed via at least two talents, in /upcoming page order for the section filters. */
export function buildMultiTalentSectionItems(
	upcoming: CatalogPoster[],
	filters: CatalogListFilters,
): CatalogPoster[] {
	const pageOrder = filterCatalogRows(upcoming, { ...filters, sort: 'followed-talents-desc' });
	return pageOrder.filter((row) => (row.followedTalentCount ?? 1) >= 2);
}

function applySection(
	def: StaticSectionDef,
	upcoming: CatalogPoster[],
): HomeUpcomingSection | null {
	const minItems = def.minItems ?? MIN_SECTION_ITEMS;
	const items =
		def.id === 'upcoming-multi-talent' || def.id === 'upcoming-multi-talent-missing-arr'
			? buildMultiTalentSectionItems(upcoming, def.filters)
			: filterCatalogRows(
					def.predicate ? upcoming.filter(def.predicate) : upcoming,
					def.filters,
				);
	if (items.length < minItems) {
		return null;
	}
	return {
		id: def.id,
		title: def.title,
		href: sectionHref(def.filters),
		items,
	};
}

/** Curated home sections from the upcoming pool — ordered for usefulness. */
export function buildHomeUpcomingSections(upcoming: CatalogPoster[]): HomeUpcomingSection[] {
	if (upcoming.length === 0) {
		return [];
	}

	const sections: HomeUpcomingSection[] = [];
	const usedIds = new Set<string>();

	const push = (section: HomeUpcomingSection | null) => {
		if (!section || usedIds.has(section.id) || sections.length >= MAX_SECTIONS) {
			return;
		}
		usedIds.add(section.id);
		sections.push(section);
	};

	push(applySection(STATIC_SECTIONS.all, upcoming));
	push(applySection(STATIC_SECTIONS.multiTalent, upcoming));
	push(applySection(STATIC_SECTIONS.multiTalentMissingArr, upcoming));

	for (const def of LATE_STATIC_SECTIONS) {
		push(applySection(def, upcoming));
	}

	return sections;
}
