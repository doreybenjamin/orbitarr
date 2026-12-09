import { eq, inArray } from 'drizzle-orm';
import { getDb } from '../db/client';
import { media } from '../db/schema';
import { asNonNegativeInteger, asFiniteNumber } from '../parse';
import { logger } from '../server/logger';
import { TmdbError, tmdb } from '../tmdb/client';
import { parseGenreNames } from '../tmdb/credits';
import { parseOriginCountries } from '../catalog/countries';
import { CREDITS_RESYNC_AFTER, ensureTitleCredits, fetchSeriesCreatedBy } from './title-credits';

type MediaRow = typeof media.$inferSelect;

const LIST_POSTER_LIMIT = 40;
const LIST_POSTER_CONCURRENCY = 4;
const LIST_POSTER_BUDGET_MS = 4_000;

export function needsMediaDetails(item: Pick<MediaRow, 'lastSyncedAt'>): boolean {
	return !item.lastSyncedAt;
}

export function needsPoster(item: Pick<MediaRow, 'posterPath'>): boolean {
	return !item.posterPath;
}

export function isTmdbNotFound(error: unknown): boolean {
	return error instanceof TmdbError && error.status === 404;
}

export async function markMediaUnavailable(item: Pick<MediaRow, 'id' | 'tmdbId' | 'type'>): Promise<void> {
	const now = new Date();
	await getDb()
		.update(media)
		.set({
			status: 'Removed',
			lastSyncedAt: now,
			creditsSyncedAt: now,
			updatedAt: now,
		})
		.where(eq(media.id, item.id));
	logger.warn({ tmdbId: item.tmdbId, type: item.type }, 'TMDb title unavailable; marked synced');
}

function needsEnrichment(item: MediaRow): boolean {
	if (!item.lastSyncedAt) {
		return true;
	}
	if (item.voteAverage == null) {
		return true;
	}
	if (item.genres == null) {
		return true;
	}
	if (item.originCountries == null) {
		return true;
	}
	return item.type === 'series' && item.seasonCount == null;
}

/** Exported for tests — mirrors enrich gating in ensureMediaDetails. */
export function needsMediaEnrichment(
	item: Pick<MediaRow, 'lastSyncedAt' | 'voteAverage' | 'genres' | 'originCountries' | 'seasonCount' | 'type'>,
): boolean {
	return needsEnrichment(item as MediaRow);
}

function needsTitleCredits(item: MediaRow): boolean {
	return !item.creditsSyncedAt || item.creditsSyncedAt < CREDITS_RESYNC_AFTER;
}

export async function ensureMediaDetails(
	item: MediaRow,
	options?: { enrich?: boolean; credits?: boolean },
): Promise<boolean> {
	const enrich = options?.enrich === true;
	const shouldFetch = enrich ? needsEnrichment(item) : needsMediaDetails(item);
	const needsCredits = options?.credits === true && needsTitleCredits(item);
	let fetched = false;
	let createdBy: Array<Record<string, unknown>> = [];

	if (shouldFetch && needsCredits && item.type === 'movie' && await tmdb.isConfigured()) {
		const [detailsResult, creditsOk] = await Promise.all([
			fetchMediaDetails(item),
			ensureTitleCredits(item, []).catch((error) => {
				logger.warn({ tmdbId: item.tmdbId, err: error }, 'title credits hydrate skipped');
				return false;
			}),
		]);
		fetched = detailsResult.fetched || creditsOk;
		return fetched;
	}

	if (shouldFetch && await tmdb.isConfigured()) {
		const result = await fetchMediaDetails(item);
		fetched = result.fetched;
		createdBy = result.createdBy;
	}
	if (needsCredits) {
		const latest = fetched
			? ((await getDb().select().from(media).where(eq(media.id, item.id)).limit(1))[0] ?? item)
			: item;
		let seriesCreatedBy = createdBy;
		if (latest.type === 'series' && seriesCreatedBy.length === 0) {
			seriesCreatedBy = await fetchSeriesCreatedBy(latest.tmdbId);
		}
		try {
			if (await ensureTitleCredits(latest, seriesCreatedBy)) {
				fetched = true;
			}
		} catch (error) {
			logger.warn({ tmdbId: item.tmdbId, err: error }, 'title credits hydrate skipped');
		}
	}
	return fetched;
}

async function fetchMediaDetails(
	item: MediaRow,
): Promise<{ fetched: boolean; createdBy: Array<Record<string, unknown>> }> {
	const now = new Date();
	try {
		if (item.type === 'movie') {
			const details = await tmdb.movieDetails(item.tmdbId);
			if (details.id !== item.tmdbId) {
				logger.warn({ tmdbId: item.tmdbId, returned: details.id }, 'TMDb movie id mismatch');
				return { fetched: false, createdBy: [] };
			}
			await getDb()
				.update(media)
				.set({
					title: details.title,
					originalTitle: details.original_title ?? item.originalTitle,
					overview: details.overview ?? item.overview,
					posterPath: details.poster_path ?? item.posterPath,
					backdropPath: details.backdrop_path ?? item.backdropPath,
					releaseDate: details.release_date ?? item.releaseDate,
					imdbId: details.imdb_id ?? item.imdbId,
					status: details.status ?? item.status,
					runtime: details.runtime ?? item.runtime,
					genres: parseGenreNames(details.genres),
					originCountries: parseOriginCountries(details.origin_country),
					voteAverage: asFiniteNumber(details.vote_average) ?? item.voteAverage,
					lastSyncedAt: now,
					updatedAt: now,
				})
				.where(eq(media.id, item.id));
			return { fetched: true, createdBy: [] };
		}

		const [details, ids] = await Promise.all([
			tmdb.tvDetails(item.tmdbId),
			tmdb.tvExternalIds(item.tmdbId),
		]);
		if (details.id !== item.tmdbId) {
			logger.warn({ tmdbId: item.tmdbId, returned: details.id }, 'TMDb series id mismatch');
			return { fetched: false, createdBy: [] };
		}
		await getDb()
			.update(media)
			.set({
				title: details.name,
				originalTitle: details.original_name ?? item.originalTitle,
				overview: details.overview ?? item.overview,
				posterPath: details.poster_path ?? item.posterPath,
				backdropPath: details.backdrop_path ?? item.backdropPath,
				firstAirDate: details.first_air_date ?? item.firstAirDate,
				status: details.status ?? item.status,
				runtime: details.episode_run_time?.[0] ?? item.runtime,
				imdbId: ids.imdb_id ?? item.imdbId,
				tvdbId: ids.tvdb_id ?? item.tvdbId,
				genres: parseGenreNames(details.genres),
				originCountries: parseOriginCountries(details.origin_country),
				seasonCount: asNonNegativeInteger(details.number_of_seasons) ?? 0,
				episodeCount: asNonNegativeInteger(details.number_of_episodes) ?? 0,
				voteAverage: asFiniteNumber(details.vote_average) ?? item.voteAverage,
				lastSyncedAt: now,
				updatedAt: now,
			})
			.where(eq(media.id, item.id));
		return { fetched: true, createdBy: details.created_by ?? [] };
	} catch (error) {
		if (isTmdbNotFound(error)) {
			await markMediaUnavailable(item);
			return { fetched: false, createdBy: [] };
		}
		throw error;
	}
}

async function runPool<T>(
	items: T[],
	concurrency: number,
	deadline: number,
	fn: (item: T) => Promise<void>,
): Promise<void> {
	let index = 0;
	async function worker() {
		while (index < items.length && Date.now() < deadline) {
			const current = items[index];
			index += 1;
			await fn(current);
		}
	}
	await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
}

export async function hydrateMissingPosters<T extends { media: MediaRow }>(
	rows: T[],
	limit = LIST_POSTER_LIMIT,
	budgetMs = LIST_POSTER_BUDGET_MS,
): Promise<T[]> {
	const targets = rows.filter((row) => needsPoster(row.media)).slice(0, limit);
	if (targets.length === 0 || !await tmdb.isConfigured()) {
		return rows;
	}

	const deadline = Date.now() + budgetMs;
	await runPool(targets, LIST_POSTER_CONCURRENCY, deadline, async (row) => {
		try {
			await ensureMediaDetails(row.media);
		} catch (error) {
			if (isTmdbNotFound(error)) {
				await markMediaUnavailable(row.media);
				return;
			}
			logger.warn({ tmdbId: row.media.tmdbId, err: error }, 'list skipped TMDb poster hydrate');
		}
	});

	const refreshed = await getDb()
		.select()
		.from(media)
		.where(
			inArray(
				media.id,
				targets.map((row) => row.media.id),
			),
		);
	const byId = new Map(refreshed.map((item) => [item.id, item]));
	return rows.map((row) => {
		const next = byId.get(row.media.id);
		return next ? { ...row, media: next } : row;
	});
}

function needsOriginCountries(item: Pick<MediaRow, 'originCountries'>): boolean {
	return item.originCountries == null;
}

function needsVoteAverage(item: Pick<MediaRow, 'voteAverage'>): boolean {
	return item.voteAverage == null;
}

export async function hydrateMissingVoteAverages<T extends { media: MediaRow }>(
	rows: T[],
	limit = LIST_POSTER_LIMIT,
	budgetMs = LIST_POSTER_BUDGET_MS,
): Promise<T[]> {
	const targets = rows.filter((row) => needsVoteAverage(row.media)).slice(0, limit);
	if (targets.length === 0 || !await tmdb.isConfigured()) {
		return rows;
	}

	const deadline = Date.now() + budgetMs;
	await runPool(targets, LIST_POSTER_CONCURRENCY, deadline, async (row) => {
		try {
			await ensureMediaDetails(row.media, { enrich: true });
		} catch (error) {
			if (isTmdbNotFound(error)) {
				await markMediaUnavailable(row.media);
				return;
			}
			logger.warn({ tmdbId: row.media.tmdbId, err: error }, 'list skipped TMDb vote hydrate');
		}
	});

	const refreshed = await getDb()
		.select()
		.from(media)
		.where(
			inArray(
				media.id,
				targets.map((row) => row.media.id),
			),
		);
	const byId = new Map(refreshed.map((item) => [item.id, item]));
	return rows.map((row) => {
		const next = byId.get(row.media.id);
		return next ? { ...row, media: next } : row;
	});
}

export async function hydrateMissingOriginCountries<T extends { media: MediaRow }>(
	rows: T[],
	limit = LIST_POSTER_LIMIT,
	budgetMs = LIST_POSTER_BUDGET_MS,
): Promise<T[]> {
	const targets = rows.filter((row) => needsOriginCountries(row.media)).slice(0, limit);
	if (targets.length === 0 || !await tmdb.isConfigured()) {
		return rows;
	}

	const deadline = Date.now() + budgetMs;
	await runPool(targets, LIST_POSTER_CONCURRENCY, deadline, async (row) => {
		try {
			await ensureMediaDetails(row.media, { enrich: true });
		} catch (error) {
			if (isTmdbNotFound(error)) {
				await markMediaUnavailable(row.media);
				return;
			}
			logger.warn({ tmdbId: row.media.tmdbId, err: error }, 'list skipped TMDb origin country hydrate');
		}
	});

	const refreshed = await getDb()
		.select()
		.from(media)
		.where(
			inArray(
				media.id,
				targets.map((row) => row.media.id),
			),
		);
	const byId = new Map(refreshed.map((item) => [item.id, item]));
	return rows.map((row) => {
		const next = byId.get(row.media.id);
		return next ? { ...row, media: next } : row;
	});
}
