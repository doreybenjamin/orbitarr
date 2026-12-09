import { and, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { media } from '../db/schema';
import { chunk } from '../parse';

export type MediaStub = {
	type: 'movie' | 'series';
	tmdbId: number;
	title: string;
	originalTitle?: string | null;
	overview?: string | null;
	posterPath?: string | null;
	backdropPath?: string | null;
	releaseDate?: string | null;
	firstAirDate?: string | null;
	imdbId?: string | null;
	tvdbId?: number | null;
	status?: string | null;
	runtime?: number | null;
	voteAverage?: number | null;
	originCountries?: string[] | null;
	markSynced?: boolean;
};

export async function upsertMediaStubs(stubs: MediaStub[]): Promise<Map<string, string>> {
	const unique = new Map<string, MediaStub>();
	for (const stub of stubs) {
		if (stub.tmdbId > 0 && stub.title) {
			unique.set(`${stub.type}:${stub.tmdbId}`, stub);
		}
	}
	const items = [...unique.values()];
	if (items.length === 0) {
		return new Map();
	}

	const db = getDb();
	const now = new Date();

	for (const group of chunk(items, 100)) {
		await db
			.insert(media)
			.values(
				group.map((stub) => ({
					type: stub.type,
					tmdbId: stub.tmdbId,
					title: stub.title,
					originalTitle: stub.originalTitle ?? null,
					overview: stub.overview ?? null,
					posterPath: stub.posterPath ?? null,
					backdropPath: stub.backdropPath ?? null,
					releaseDate: stub.releaseDate ?? null,
					firstAirDate: stub.firstAirDate ?? null,
					imdbId: stub.imdbId ?? null,
					tvdbId: stub.tvdbId ?? null,
					status: stub.status ?? null,
					runtime: stub.runtime ?? null,
					voteAverage: stub.voteAverage ?? null,
					originCountries: stub.originCountries ?? null,
					lastSyncedAt: stub.markSynced ? now : null,
					updatedAt: now,
				})),
			)
			.onConflictDoUpdate({
				target: [media.type, media.tmdbId],
				set: {
					title: sql`excluded.title`,
					originalTitle: sql`COALESCE(excluded.original_title, "media"."original_title")`,
					overview: sql`COALESCE(excluded.overview, "media"."overview")`,
					posterPath: sql`COALESCE(excluded.poster_path, "media"."poster_path")`,
					backdropPath: sql`COALESCE(excluded.backdrop_path, "media"."backdrop_path")`,
					releaseDate: sql`COALESCE(excluded.release_date, "media"."release_date")`,
					firstAirDate: sql`COALESCE(excluded.first_air_date, "media"."first_air_date")`,
					imdbId: sql`COALESCE(excluded.imdb_id, "media"."imdb_id")`,
					tvdbId: sql`COALESCE(excluded.tvdb_id, "media"."tvdb_id")`,
					status: sql`COALESCE(excluded.status, "media"."status")`,
					runtime: sql`COALESCE(excluded.runtime, "media"."runtime")`,
					voteAverage: sql`COALESCE(excluded.vote_average, "media"."vote_average")`,
					originCountries: sql`COALESCE(excluded.origin_countries, "media"."origin_countries")`,
					lastSyncedAt: sql`COALESCE(excluded.last_synced_at, "media"."last_synced_at")`,
					updatedAt: now,
				},
			});
	}

	return loadMediaIds(items.map((item) => ({ type: item.type, tmdbId: item.tmdbId })));
}

export async function loadMediaIds(
	keys: Array<{ type: 'movie' | 'series'; tmdbId: number }>,
): Promise<Map<string, string>> {
	const map = new Map<string, string>();
	const db = getDb();
	for (const group of chunk(keys, 200)) {
		const movieIds = group.filter((item) => item.type === 'movie').map((item) => item.tmdbId);
		const seriesIds = group.filter((item) => item.type === 'series').map((item) => item.tmdbId);
		if (movieIds.length > 0) {
			const rows = await db
				.select({ id: media.id, tmdbId: media.tmdbId, type: media.type })
				.from(media)
				.where(and(eq(media.type, 'movie'), inArray(media.tmdbId, movieIds)));
			for (const row of rows) {
				map.set(`${row.type}:${row.tmdbId}`, row.id);
			}
		}
		if (seriesIds.length > 0) {
			const rows = await db
				.select({ id: media.id, tmdbId: media.tmdbId, type: media.type })
				.from(media)
				.where(and(eq(media.type, 'series'), inArray(media.tmdbId, seriesIds)));
			for (const row of rows) {
				map.set(`${row.type}:${row.tmdbId}`, row.id);
			}
		}
	}
	return map;
}
