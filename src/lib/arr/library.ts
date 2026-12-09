import { eq, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { arrInstances, arrMedia, arrQualityProfiles } from '../db/schema';
import { enqueueJob } from '../jobs/queue';
import { upsertMediaStubs } from '../media/store';
import { asPositiveInteger, asString, chunk } from '../parse';
import { logger } from '../server/logger';
import { tmdb } from '../tmdb/client';
import { hasTmdbId, parseArrMovie, parseArrSeries, type ParsedArrTitle } from './parse';
import { openRadarr, openSonarr, syncArrCatalog } from './service';

const TMDB_FIND_BUDGET = 20;

async function loadProfileMap(arrInstanceId: string): Promise<Map<number, string>> {
	const rows = await getDb()
		.select({ id: arrQualityProfiles.id, externalId: arrQualityProfiles.externalId })
		.from(arrQualityProfiles)
		.where(eq(arrQualityProfiles.arrInstanceId, arrInstanceId));
	return new Map(rows.map((row) => [row.externalId, row.id]));
}

async function persistRootFolder(instanceId: string, current: string | null, path: string | null): Promise<void> {
	if (!path || current) {
		return;
	}
	await getDb()
		.update(arrInstances)
		.set({ defaultRootFolderPath: path, updatedAt: new Date() })
		.where(eq(arrInstances.id, instanceId));
}

function tagsEqual(a: number[], b: number[]): boolean {
	if (a.length !== b.length) {
		return false;
	}
	const left = [...a].sort((x, y) => x - y);
	const right = [...b].sort((x, y) => x - y);
	return left.every((value, index) => value === right[index]);
}

async function upsertArrMediaRows(
	arrInstanceId: string,
	rows: Array<{
		mediaId: string;
		externalId: number;
		qualityProfileId: string | null;
		tags: number[];
		monitored: boolean;
		status: string | null;
		hasFile: boolean;
		qualityName: string | null;
	}>,
): Promise<void> {
	if (rows.length === 0) {
		return;
	}
	const db = getDb();
	const existing = await db
		.select({
			mediaId: arrMedia.mediaId,
			externalId: arrMedia.externalId,
			qualityProfileId: arrMedia.qualityProfileId,
			tags: arrMedia.tags,
			monitored: arrMedia.monitored,
			status: arrMedia.status,
			hasFile: arrMedia.hasFile,
			qualityName: arrMedia.qualityName,
		})
		.from(arrMedia)
		.where(eq(arrMedia.arrInstanceId, arrInstanceId));
	const byMediaId = new Map(existing.map((row) => [row.mediaId, row]));
	const changed = rows.filter((row) => {
		const prev = byMediaId.get(row.mediaId);
		if (!prev) {
			return true;
		}
		return (
			prev.externalId !== row.externalId ||
			prev.qualityProfileId !== row.qualityProfileId ||
			prev.monitored !== row.monitored ||
			prev.status !== row.status ||
			prev.hasFile !== row.hasFile ||
			prev.qualityName !== row.qualityName ||
			!tagsEqual(prev.tags ?? [], row.tags)
		);
	});
	if (changed.length === 0) {
		return;
	}
	const now = new Date();
	for (const group of chunk(changed, 100)) {
		await db
			.insert(arrMedia)
			.values(
				group.map((row) => ({
					mediaId: row.mediaId,
					arrInstanceId,
					externalId: row.externalId,
					qualityProfileId: row.qualityProfileId,
					tags: row.tags,
					monitored: row.monitored,
					status: row.status,
					hasFile: row.hasFile,
					qualityName: row.qualityName,
					updatedAt: now,
					lastSyncedAt: now,
				})),
			)
			.onConflictDoUpdate({
				target: [arrMedia.mediaId, arrMedia.arrInstanceId],
				set: {
					externalId: sql`excluded.external_id`,
					qualityProfileId: sql`excluded.quality_profile_id`,
					tags: sql`excluded.tags`,
					monitored: sql`excluded.monitored`,
					status: sql`excluded.status`,
					hasFile: sql`excluded.has_file`,
					qualityName: sql`excluded.quality_name`,
					updatedAt: now,
					lastSyncedAt: now,
				},
			});
	}
}

async function markLibrarySynced(instanceId: string): Promise<void> {
	await getDb()
		.update(arrInstances)
		.set({ lastLibrarySyncedAt: new Date(), updatedAt: new Date() })
		.where(eq(arrInstances.id, instanceId));
}

async function resolveMissingTmdbId(item: ParsedArrTitle): Promise<ParsedArrTitle> {
	if (item.tmdbId || !await tmdb.isConfigured()) {
		return item;
	}
	const source = item.tvdbId
		? ({ id: String(item.tvdbId), kind: 'tvdb_id' as const })
		: item.imdbId
			? ({ id: item.imdbId, kind: 'imdb_id' as const })
			: null;
	if (!source) {
		return item;
	}
	const payload = await tmdb.findByExternalId(source.id, source.kind);
	const hit = payload.tv_results?.[0];
	const tmdbId = asPositiveInteger(hit?.id);
	if (!tmdbId) {
		return item;
	}
	return {
		...item,
		tmdbId,
		posterPath: item.posterPath ?? (asString(hit?.poster_path)?.startsWith('/') ? asString(hit?.poster_path) : null),
		overview: item.overview ?? asString(hit?.overview),
		firstAirDate: item.firstAirDate ?? asString(hit?.first_air_date),
	};
}

export async function syncRadarrLibrary(): Promise<{ movies: number; skipped: number }> {
	const opened = await openRadarr();
	if (!opened) {
		logger.info({ type: 'radarr' }, 'arr library sync skipped — instance missing or disabled');
		return { movies: 0, skipped: 0 };
	}

	await syncArrCatalog('radarr');
	const [movies, folders] = await Promise.all([
		opened.client.listMovies(),
		opened.client.listRootFolders(),
	]);
	const accessible = folders.find((folder) => folder.accessible !== false)?.path ?? folders[0]?.path ?? null;
	await persistRootFolder(opened.row.id, opened.row.defaultRootFolderPath, accessible ?? null);

	const parsed = movies.map(parseArrMovie).filter((item): item is ParsedArrTitle => Boolean(item));
	const valid = parsed.filter(hasTmdbId);
	const skipped = movies.length - valid.length;
	const ids = await upsertMediaStubs(
		valid.map((movie) => ({
			type: 'movie',
			tmdbId: movie.tmdbId,
			title: movie.title,
			overview: movie.overview,
			posterPath: movie.posterPath,
			backdropPath: movie.backdropPath,
			releaseDate: movie.releaseDate,
			imdbId: movie.imdbId,
			status: movie.status,
		})),
	);
	const profiles = await loadProfileMap(opened.row.id);
	const rows = [];
	for (const movie of valid) {
		const mediaId = ids.get(`movie:${movie.tmdbId}`);
		if (!mediaId) {
			continue;
		}
		rows.push({
			mediaId,
			externalId: movie.externalId,
			qualityProfileId: movie.qualityProfileId ? (profiles.get(movie.qualityProfileId) ?? null) : null,
			tags: movie.tags,
			monitored: movie.monitored,
			status: movie.status,
			hasFile: movie.hasFile,
			qualityName: movie.qualityName,
		});
	}
	await upsertArrMediaRows(opened.row.id, rows);
	await markLibrarySynced(opened.row.id);
	await enqueueJob({ jobType: 'sync_media', entityType: 'media', entityId: 'stale' });
	logger.info({ type: 'radarr', movies: rows.length, skipped }, 'arr library synced');
	return { movies: rows.length, skipped };
}

export async function syncSonarrLibrary(): Promise<{ series: number; skipped: number }> {
	const opened = await openSonarr();
	if (!opened) {
		logger.info({ type: 'sonarr' }, 'arr library sync skipped — instance missing or disabled');
		return { series: 0, skipped: 0 };
	}

	await syncArrCatalog('sonarr');
	const [series, folders] = await Promise.all([
		opened.client.listSeries(),
		opened.client.listRootFolders(),
	]);
	const accessible = folders.find((folder) => folder.accessible !== false)?.path ?? folders[0]?.path ?? null;
	await persistRootFolder(opened.row.id, opened.row.defaultRootFolderPath, accessible ?? null);

	const parsed = series.map(parseArrSeries).filter((item): item is ParsedArrTitle => Boolean(item));
	const resolved: ParsedArrTitle[] = [];
	let finds = 0;
	for (const item of parsed) {
		if (item.tmdbId) {
			resolved.push(item);
			continue;
		}
		if (finds >= TMDB_FIND_BUDGET) {
			continue;
		}
		finds += 1;
		try {
			const withTmdb = await resolveMissingTmdbId(item);
			if (withTmdb.tmdbId) {
				resolved.push(withTmdb);
			}
		} catch (error) {
			logger.warn({ tvdbId: item.tvdbId, err: error }, 'sonarr title skipped — TMDb find failed');
		}
	}

	const linked = resolved.filter(hasTmdbId);
	const skipped = series.length - linked.length;
	const ids = await upsertMediaStubs(
		linked.map((item) => ({
			type: 'series',
			tmdbId: item.tmdbId,
			title: item.title,
			overview: item.overview,
			posterPath: item.posterPath,
			backdropPath: item.backdropPath,
			firstAirDate: item.firstAirDate,
			imdbId: item.imdbId,
			tvdbId: item.tvdbId,
			status: item.status,
		})),
	);
	const profiles = await loadProfileMap(opened.row.id);
	const rows = [];
	for (const item of linked) {
		const mediaId = ids.get(`series:${item.tmdbId}`);
		if (!mediaId) {
			continue;
		}
		rows.push({
			mediaId,
			externalId: item.externalId,
			qualityProfileId: item.qualityProfileId ? (profiles.get(item.qualityProfileId) ?? null) : null,
			tags: item.tags,
			monitored: item.monitored,
			status: item.status,
			hasFile: item.hasFile,
			qualityName: item.qualityName,
		});
	}
	await upsertArrMediaRows(opened.row.id, rows);
	await markLibrarySynced(opened.row.id);
	await enqueueJob({ jobType: 'sync_media', entityType: 'media', entityId: 'stale' });
	logger.info({ type: 'sonarr', series: rows.length, skipped, finds }, 'arr library synced');
	return { series: rows.length, skipped };
}
