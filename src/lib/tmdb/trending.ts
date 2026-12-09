import { eq, inArray } from 'drizzle-orm';
import { getDb } from '../db/client';
import { tmdbLists } from '../db/schema';
import { upsertMediaStubs, type MediaStub } from '../media/store';
import { parseOriginCountries } from '../catalog/countries';
import { asFiniteNumber, asPositiveInteger, asRecord, asString } from '../parse';
import { logger } from '../server/logger';
import { tmdb } from './client';

export const TRENDING_MOVIE_KEY = 'trending_movie_week';
export const TRENDING_SERIES_KEY = 'trending_tv_week';
const TRENDING_TTL_MS = 12 * 60 * 60 * 1000;
const TRENDING_LIMIT = 100;
const TRENDING_PAGE_SIZE = 20;
const TRENDING_MAX_PAGES = 5;
/** Single-page cache from before multi-page trending (≈20 TMDb results). */
const LEGACY_TRENDING_CACHE_SIZE = 20;

export function parseTrendingResults(
	payload: { results?: unknown[] } | null | undefined,
	type: 'movie' | 'series',
	max = TRENDING_LIMIT,
): MediaStub[] {
	const stubs: MediaStub[] = [];
	for (const item of payload?.results ?? []) {
		const row = asRecord(item);
		if (!row) continue;
		const tmdbId = asPositiveInteger(row.id);
		const title = type === 'movie' ? asString(row.title) : asString(row.name);
		if (!tmdbId || !title) continue;
		const posterPath = asString(row.poster_path);
		const backdropPath = asString(row.backdrop_path);
		stubs.push({
			type,
			tmdbId,
			title,
			originalTitle: asString(row.original_title) ?? asString(row.original_name),
			overview: asString(row.overview),
			posterPath: posterPath?.startsWith('/') ? posterPath : null,
			backdropPath: backdropPath?.startsWith('/') ? backdropPath : null,
			releaseDate: type === 'movie' ? asString(row.release_date) : null,
			firstAirDate: type === 'series' ? asString(row.first_air_date) : null,
			voteAverage: asFiniteNumber(row.vote_average),
			originCountries: parseOriginCountries(row.origin_country),
		});
		if (stubs.length >= TRENDING_LIMIT) break;
	}
	return stubs;
}

function isFresh(fetchedAt: Date | null | undefined): boolean {
	if (!fetchedAt) return false;
	return Date.now() - fetchedAt.getTime() < TRENDING_TTL_MS;
}

export function isTrendingCacheStale(fetchedAt: Date | null | undefined, ids: number[]): boolean {
	if (!isFresh(fetchedAt)) return true;
	if (ids.length === 0) return true;
	// Expand legacy single-page caches once; do not refresh on every visit when < TRENDING_LIMIT.
	return ids.length <= LEGACY_TRENDING_CACHE_SIZE;
}

async function refreshList(listKey: string, type: 'movie' | 'series'): Promise<void> {
	if (!await tmdb.isConfigured()) return;
	const kind = type === 'movie' ? 'movie' : 'tv';
	const stubs: MediaStub[] = [];
	const seen = new Set<number>();
	for (let page = 1; page <= TRENDING_MAX_PAGES && stubs.length < TRENDING_LIMIT; page += 1) {
		const payload = await tmdb.trending(kind, 'week', page);
		const batch = parseTrendingResults(payload, type, TRENDING_LIMIT - stubs.length);
		for (const stub of batch) {
			if (seen.has(stub.tmdbId)) continue;
			seen.add(stub.tmdbId);
			stubs.push(stub);
		}
		if (batch.length < TRENDING_PAGE_SIZE) break;
	}
	await upsertMediaStubs(stubs);
	const now = new Date();
	await getDb()
		.insert(tmdbLists)
		.values({
			listKey,
			tmdbIds: stubs.map((stub) => stub.tmdbId),
			fetchedAt: now,
		})
		.onConflictDoUpdate({
			target: tmdbLists.listKey,
			set: {
				tmdbIds: stubs.map((stub) => stub.tmdbId),
				fetchedAt: now,
			},
		});
	logger.info({ listKey, count: stubs.length }, 'TMDb trending list cached');
}

export async function ensureTrendingFresh(): Promise<void> {
	if (!await tmdb.isConfigured()) return;
	try {
		const db = getDb();
		const rows = await db
			.select()
			.from(tmdbLists)
			.where(inArray(tmdbLists.listKey, [TRENDING_MOVIE_KEY, TRENDING_SERIES_KEY]));
		const byKey = new Map(rows.map((row) => [row.listKey, row]));
		const movieCached = byKey.get(TRENDING_MOVIE_KEY);
		const seriesCached = byKey.get(TRENDING_SERIES_KEY);
		const movieIds = parseTmdbIdList(movieCached?.tmdbIds);
		const seriesIds = parseTmdbIdList(seriesCached?.tmdbIds);
		const movieStale = isTrendingCacheStale(movieCached?.fetchedAt, movieIds);
		const seriesStale = isTrendingCacheStale(seriesCached?.fetchedAt, seriesIds);
		if (!movieStale && !seriesStale) return;
		if (movieStale) await refreshList(TRENDING_MOVIE_KEY, 'movie');
		if (seriesStale) await refreshList(TRENDING_SERIES_KEY, 'series');
	} catch (error) {
		logger.warn({ err: error }, 'TMDb trending refresh skipped');
	}
}

export function parseTmdbIdList(value: unknown): number[] {
	const raw =
		Array.isArray(value) ? value
		: typeof value === 'string' ? value.replace(/[{}]/g, '').split(',')
		: [];
	const ids: number[] = [];
	for (const item of raw) {
		const id = typeof item === 'number' ? item : Number(String(item).trim());
		if (Number.isInteger(id) && id > 0) ids.push(id);
	}
	return ids;
}

export async function cachedTrendingIds(listKey: string): Promise<number[]> {
	try {
		const [cached] = await getDb().select().from(tmdbLists).where(eq(tmdbLists.listKey, listKey)).limit(1);
		return parseTmdbIdList(cached?.tmdbIds);
	} catch (error) {
		logger.warn({ err: error, listKey }, 'TMDb trending cache unread');
		return [];
	}
}
