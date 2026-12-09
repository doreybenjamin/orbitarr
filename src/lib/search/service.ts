import { eq, inArray } from 'drizzle-orm';
import { getDb } from '../db/client';
import { talentFollows, talents } from '../db/schema';
import { tmdb } from '../tmdb/client';
import {
	parseMovieSearchHit,
	parseMultiSearchResults,
	parseSeriesSearchHit,
	parseTalentSearchHit,
} from './parse';
import type { SearchHit, SearchResponse, SearchScope } from './types';

const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 120;

export function normalizeSearchQuery(query: string): string {
	return query.trim().slice(0, MAX_QUERY_LENGTH);
}

export function parseSearchScope(value: string | null | undefined): SearchScope {
	if (value === 'talent' || value === 'movie' || value === 'series') {
		return value;
	}
	return 'all';
}

export function parseSearchPage(value: string | null | undefined): number {
	const page = Number(value);
	if (!Number.isInteger(page) || page < 1) {
		return 1;
	}
	return Math.min(page, 500);
}

async function followedTalentIds(tmdbIds: number[]): Promise<Set<number>> {
	if (tmdbIds.length === 0) {
		return new Set();
	}
	const rows = await getDb()
		.select({ tmdbId: talents.tmdbId })
		.from(talentFollows)
		.innerJoin(talents, eq(talents.id, talentFollows.talentId))
		.where(inArray(talents.tmdbId, tmdbIds));
	return new Set(rows.map((row) => row.tmdbId));
}

function buildResponse(results: SearchHit[], page: number, totalPages: number, totalResults: number): SearchResponse {
	return {
		results,
		page,
		totalPages,
		totalResults,
		hasMore: page < totalPages,
	};
}

export async function searchCatalog(query: string, scope: SearchScope, page: number): Promise<SearchResponse> {
	const trimmed = normalizeSearchQuery(query);
	if (trimmed.length < MIN_QUERY_LENGTH) {
		return buildResponse([], 1, 0, 0);
	}

	if (scope === 'all') {
		const payload = await tmdb.searchMulti(trimmed, page);
		const personIds = payload.results
			.filter((item) => item.media_type === 'person')
			.map((item) => item.id);
		const followed = await followedTalentIds(personIds);
		const results = parseMultiSearchResults(payload, followed);
		return buildResponse(results, payload.page, payload.total_pages, payload.total_results);
	}

	if (scope === 'talent') {
		const payload = await tmdb.searchPerson(trimmed, page);
		const followed = await followedTalentIds(payload.results.map((item) => item.id));
		const results = payload.results.flatMap((item) => {
			const hit = parseTalentSearchHit(item, followed.has(item.id));
			return hit ? [hit] : [];
		});
		return buildResponse(results, payload.page, payload.total_pages, payload.total_results);
	}

	if (scope === 'movie') {
		const payload = await tmdb.searchMovie(trimmed, page);
		const results = payload.results.flatMap((item) => {
			const hit = parseMovieSearchHit(item);
			return hit ? [hit] : [];
		});
		return buildResponse(results, payload.page, payload.total_pages, payload.total_results);
	}

	const payload = await tmdb.searchTv(trimmed, page);
	const results = payload.results.flatMap((item) => {
		const hit = parseSeriesSearchHit(item);
		return hit ? [hit] : [];
	});
	return buildResponse(results, payload.page, payload.total_pages, payload.total_results);
}

/** Backward-compatible talent-only search (page 1). */
export async function searchTalent(query: string, page = 1) {
	const response = await searchCatalog(query, 'talent', page);
	return response.results.filter((item): item is Extract<SearchHit, { kind: 'talent' }> => item.kind === 'talent');
}
