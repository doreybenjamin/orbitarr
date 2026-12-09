import { and, eq } from 'drizzle-orm';
import { recordActivity } from '../activity';
import { getDb } from '../db/client';
import { arrMedia, arrQualityProfiles, arrTags, media } from '../db/schema';
import { JobError } from '../jobs/errors';
import { logger } from '../server/logger';
import { tmdb } from '../tmdb/client';
import { openRadarr, openSonarr } from './service';

type MediaRow = typeof media.$inferSelect;

export type AddIntent =
	| { mode: 'automation' }
	| { mode: 'manual'; qualityProfileId: string; tagIds?: string[] };

async function resolveAddPlan(
	mediaId: string,
	kind: 'movie' | 'series',
	intent: AddIntent,
): Promise<{ profileId: string; tagIds: string[]; reason: string; followId?: string } | 'skipped'> {
	// Product direction: never push to *arr from automation/jobs — only manual Add.
	if (intent.mode === 'automation') {
		logger.info({ mediaId, kind }, 'skip add — automation disabled');
		return 'skipped';
	}
	return {
		profileId: intent.qualityProfileId,
		tagIds: intent.tagIds ?? [],
		reason: 'manual',
	};
}

async function localTagExternalIds(tagIds: string[], arrInstanceId: string): Promise<number[]> {
	if (tagIds.length === 0) {
		return [];
	}
	const rows = await getDb()
		.select({ id: arrTags.id, externalId: arrTags.externalId })
		.from(arrTags)
		.where(eq(arrTags.arrInstanceId, arrInstanceId));
	const wanted = new Set(tagIds);
	return rows.filter((row) => wanted.has(row.id)).map((row) => row.externalId);
}

async function localProfileExternalId(profileId: string, arrInstanceId: string): Promise<number> {
	const rows = await getDb()
		.select({ externalId: arrQualityProfiles.externalId })
		.from(arrQualityProfiles)
		.where(and(eq(arrQualityProfiles.id, profileId), eq(arrQualityProfiles.arrInstanceId, arrInstanceId)))
		.limit(1);
	if (!rows[0]) {
		throw new JobError('Quality profile is not on this Arr instance', false, 400);
	}
	return rows[0].externalId;
}

async function upsertLocalArrMedia(
	arrInstanceId: string,
	mediaId: string,
	externalId: number,
	qualityProfileExternalId: number | null,
	tags: number[],
	monitored: boolean,
	status: string | null,
	hasFile: boolean,
	qualityName: string | null,
): Promise<void> {
	let qualityProfileId: string | null = null;
	if (qualityProfileExternalId) {
		const [profile] = await getDb()
			.select({ id: arrQualityProfiles.id })
			.from(arrQualityProfiles)
			.where(
				and(
					eq(arrQualityProfiles.arrInstanceId, arrInstanceId),
					eq(arrQualityProfiles.externalId, qualityProfileExternalId),
				),
			)
			.limit(1);
		qualityProfileId = profile?.id ?? null;
	}

	await getDb()
		.insert(arrMedia)
		.values({
			mediaId,
			arrInstanceId,
			externalId,
			qualityProfileId,
			tags,
			monitored,
			status,
			hasFile,
			qualityName,
			updatedAt: new Date(),
			lastSyncedAt: new Date(),
		})
		.onConflictDoUpdate({
			target: [arrMedia.mediaId, arrMedia.arrInstanceId],
			set: {
				externalId,
				qualityProfileId,
				tags,
				monitored,
				status,
				hasFile,
				qualityName,
				updatedAt: new Date(),
				lastSyncedAt: new Date(),
			},
		});
}

export async function addMovieToRadarr(
	mediaId: string,
	intent: AddIntent = { mode: 'automation' },
): Promise<'added' | 'exists' | 'skipped'> {
	const [item] = await getDb().select().from(media).where(eq(media.id, mediaId)).limit(1);
	if (!item || item.type !== 'movie') {
		throw new JobError('Movie not found', false, 400);
	}

	const opened = await openRadarr();
	if (!opened) {
		throw new JobError('Radarr is not configured', false, 400);
	}

	const existingLocal = await getDb()
		.select({ id: arrMedia.id })
		.from(arrMedia)
		.where(and(eq(arrMedia.mediaId, mediaId), eq(arrMedia.arrInstanceId, opened.row.id)))
		.limit(1);
	if (existingLocal[0]) {
		return 'exists';
	}

	const rootFolderPath = opened.row.defaultRootFolderPath;
	if (!rootFolderPath) {
		throw new JobError('Radarr has no default root folder', false, 400);
	}

	// Parallelize the independent Arr/DB lookups that used to run sequentially.
	const [already, plan, lookup] = await Promise.all([
		opened.client.listMovies(item.tmdbId),
		resolveAddPlan(mediaId, 'movie', intent),
		opened.client.lookupByTmdbId(item.tmdbId),
	]);
	if (already[0]) {
		await upsertLocalArrMedia(
			opened.row.id,
			mediaId,
			already[0].id,
			already[0].qualityProfileId ?? null,
			already[0].tags ?? [],
			already[0].monitored ?? true,
			already[0].status ?? null,
			already[0].hasFile ?? false,
			already[0].movieFile?.quality?.quality?.name ?? null,
		);
		return 'exists';
	}
	if (plan === 'skipped') {
		logger.info({ mediaId, tmdbId: item.tmdbId }, 'add to radarr skipped');
		return 'skipped';
	}
	if (!lookup?.tmdbId || lookup.tmdbId !== item.tmdbId) {
		throw new JobError('Radarr lookup returned an unexpected movie', false, 400);
	}

	const [qualityProfileId, tags] = await Promise.all([
		localProfileExternalId(plan.profileId, opened.row.id),
		localTagExternalIds(plan.tagIds, opened.row.id),
	]);

	const added = await opened.client.addMovie({
		...lookup,
		qualityProfileId,
		rootFolderPath,
		monitored: true,
		tags,
		addOptions: { searchForMovie: false },
	});
	if (!added?.id) {
		throw new JobError('Radarr did not confirm the addition', true, 502);
	}

	await upsertLocalArrMedia(
		opened.row.id,
		mediaId,
		added.id,
		qualityProfileId,
		tags,
		true,
		added.status ?? null,
		added.hasFile ?? false,
		added.movieFile?.quality?.quality?.name ?? null,
	);
	await recordActivity({
		action: 'movie_added',
		entityType: 'media',
		entityId: mediaId,
		detail: {
			title: item.title,
			tmdbId: item.tmdbId,
			qualityProfileId,
			tags,
			reason: plan.reason,
			followId: plan.followId,
		},
	});
	logger.info({ mediaId, tmdbId: item.tmdbId, externalId: added.id }, 'added movie to radarr');
	return 'added';
}

export async function addSeriesToSonarr(
	mediaId: string,
	intent: AddIntent = { mode: 'automation' },
): Promise<'added' | 'exists' | 'skipped'> {
	const [item] = await getDb().select().from(media).where(eq(media.id, mediaId)).limit(1);
	if (!item || item.type !== 'series') {
		throw new JobError('Series not found', false, 400);
	}

	const opened = await openSonarr();
	if (!opened) {
		throw new JobError('Sonarr is not configured', false, 400);
	}

	const existingLocal = await getDb()
		.select({ id: arrMedia.id })
		.from(arrMedia)
		.where(and(eq(arrMedia.mediaId, mediaId), eq(arrMedia.arrInstanceId, opened.row.id)))
		.limit(1);
	if (existingLocal[0]) {
		return 'exists';
	}

	const rootFolderPath = opened.row.defaultRootFolderPath;
	if (!rootFolderPath) {
		throw new JobError('Sonarr has no default root folder', false, 400);
	}

	let tvdbId = item.tvdbId;
	if (!tvdbId) {
		const ids = await tmdb.tvExternalIds(item.tmdbId);
		tvdbId = ids.tvdb_id ?? null;
		if (tvdbId) {
			await getDb()
				.update(media)
				.set({ tvdbId, imdbId: ids.imdb_id ?? item.imdbId, updatedAt: new Date() })
				.where(eq(media.id, mediaId));
		}
	}
	if (!tvdbId) {
		throw new JobError('Series has no tvdbId from TMDb', false, 400);
	}

	const [already, plan, lookup] = await Promise.all([
		opened.client.listSeries(tvdbId),
		resolveAddPlan(mediaId, 'series', intent),
		opened.client.lookup(`tvdb:${tvdbId}`),
	]);
	if (already[0]) {
		await upsertLocalArrMedia(
			opened.row.id,
			mediaId,
			already[0].id,
			already[0].qualityProfileId ?? null,
			already[0].tags ?? [],
			already[0].monitored ?? true,
			already[0].status ?? null,
			(already[0].statistics?.episodeFileCount ?? 0) > 0,
			null,
		);
		return 'exists';
	}
	if (plan === 'skipped') {
		logger.info({ mediaId, tmdbId: item.tmdbId }, 'add to sonarr skipped');
		return 'skipped';
	}

	const match = lookup.find((entry) => entry.tvdbId === tvdbId);
	if (!match) {
		throw new JobError('Sonarr lookup returned no matching series', false, 400);
	}

	const [qualityProfileId, tags] = await Promise.all([
		localProfileExternalId(plan.profileId, opened.row.id),
		localTagExternalIds(plan.tagIds, opened.row.id),
	]);

	const added = await opened.client.addSeries({
		...match,
		qualityProfileId,
		rootFolderPath,
		monitored: true,
		seasonFolder: match.seasonFolder ?? true,
		tags,
		addOptions: { searchForMissingEpisodes: false, searchForCutoffUnmetEpisodes: false },
	});
	if (!added?.id) {
		throw new JobError('Sonarr did not confirm the addition', true, 502);
	}

	await upsertLocalArrMedia(
		opened.row.id,
		mediaId,
		added.id,
		qualityProfileId,
		tags,
		true,
		added.status ?? null,
		false,
		null,
	);
	await recordActivity({
		action: 'series_added',
		entityType: 'media',
		entityId: mediaId,
		detail: {
			title: item.title,
			tmdbId: item.tmdbId,
			tvdbId,
			qualityProfileId,
			tags,
			reason: plan.reason,
			followId: plan.followId,
		},
	});
	logger.info({ mediaId, tmdbId: item.tmdbId, externalId: added.id }, 'added series to sonarr');
	return 'added';
}

export async function updateArrMediaSettings(
	mediaId: string,
	input: { qualityProfileId: string; tagIds: string[] },
): Promise<'updated'> {
	const [item] = await getDb().select().from(media).where(eq(media.id, mediaId)).limit(1);
	if (!item) {
		throw new JobError('Title not found', false, 404);
	}

	if (item.type === 'movie') {
		const opened = await openRadarr();
		if (!opened) {
			throw new JobError('Radarr is not configured', false, 400);
		}
		const [local] = await getDb()
			.select()
			.from(arrMedia)
			.where(and(eq(arrMedia.mediaId, mediaId), eq(arrMedia.arrInstanceId, opened.row.id)))
			.limit(1);
		if (!local) {
			throw new JobError('Movie is not in Radarr', false, 404);
		}

		const uniqueTagIds = [...new Set(input.tagIds)];
		const qualityProfileId = await localProfileExternalId(input.qualityProfileId, opened.row.id);
		const tags = await localTagExternalIds(uniqueTagIds, opened.row.id);
		if (tags.length !== uniqueTagIds.length) {
			throw new JobError('One or more tags do not belong to this Radarr instance', false, 400);
		}

		const current = await opened.client.getMovie(local.externalId);
		if (!current?.id || current.id !== local.externalId || current.tmdbId !== item.tmdbId) {
			throw new JobError('Radarr returned an unexpected movie', false, 502);
		}

		const updated = await opened.client.updateMovie(local.externalId, {
			...current,
			qualityProfileId,
			tags,
			addOptions: undefined,
		});
		if (!updated?.id || updated.id !== local.externalId) {
			throw new JobError('Radarr did not confirm the update', true, 502);
		}

		await upsertLocalArrMedia(
			opened.row.id,
			mediaId,
			updated.id,
			qualityProfileId,
			tags,
			updated.monitored ?? local.monitored,
			updated.status ?? local.status,
			updated.hasFile ?? local.hasFile,
			updated.movieFile?.quality?.quality?.name ?? local.qualityName,
		);
		await recordActivity({
			action: 'arr_media_updated',
			entityType: 'media',
			entityId: mediaId,
			detail: {
				title: item.title,
				tmdbId: item.tmdbId,
				target: 'radarr',
				qualityProfileId,
				tags,
			},
		});
		logger.info({ mediaId, tmdbId: item.tmdbId, externalId: updated.id }, 'updated movie in radarr');
		return 'updated';
	}

	const opened = await openSonarr();
	if (!opened) {
		throw new JobError('Sonarr is not configured', false, 400);
	}
	const [local] = await getDb()
		.select()
		.from(arrMedia)
		.where(and(eq(arrMedia.mediaId, mediaId), eq(arrMedia.arrInstanceId, opened.row.id)))
		.limit(1);
	if (!local) {
		throw new JobError('Series is not in Sonarr', false, 404);
	}

	const uniqueTagIds = [...new Set(input.tagIds)];
	const qualityProfileId = await localProfileExternalId(input.qualityProfileId, opened.row.id);
	const tags = await localTagExternalIds(uniqueTagIds, opened.row.id);
	if (tags.length !== uniqueTagIds.length) {
		throw new JobError('One or more tags do not belong to this Sonarr instance', false, 400);
	}

	const current = await opened.client.getSeries(local.externalId);
	if (!current?.id || current.id !== local.externalId) {
		throw new JobError('Sonarr returned an unexpected series', false, 502);
	}
	if (current.tmdbId && current.tmdbId !== item.tmdbId) {
		throw new JobError('Sonarr series TMDb id does not match', false, 502);
	}

	const updated = await opened.client.updateSeries(local.externalId, {
		...current,
		qualityProfileId,
		tags,
		addOptions: undefined,
	});
	if (!updated?.id || updated.id !== local.externalId) {
		throw new JobError('Sonarr did not confirm the update', true, 502);
	}

	await upsertLocalArrMedia(
		opened.row.id,
		mediaId,
		updated.id,
		qualityProfileId,
		tags,
		updated.monitored ?? local.monitored,
		updated.status ?? local.status,
		(updated.statistics?.episodeFileCount ?? 0) > 0 || local.hasFile,
		local.qualityName,
	);
	await recordActivity({
		action: 'arr_media_updated',
		entityType: 'media',
		entityId: mediaId,
		detail: {
			title: item.title,
			tmdbId: item.tmdbId,
			target: 'sonarr',
			qualityProfileId,
			tags,
		},
	});
	logger.info({ mediaId, tmdbId: item.tmdbId, externalId: updated.id }, 'updated series in sonarr');
	return 'updated';
}

export async function syncLocalArrMediaFromRemote(item: MediaRow): Promise<boolean> {
	if (item.type === 'movie') {
		const opened = await openRadarr();
		if (!opened) {
			return false;
		}
		const [local] = await getDb()
			.select({ id: arrMedia.id })
			.from(arrMedia)
			.where(and(eq(arrMedia.mediaId, item.id), eq(arrMedia.arrInstanceId, opened.row.id)))
			.limit(1);
		if (local) {
			return true;
		}
		const remote = await opened.client.listMovies(item.tmdbId);
		const match = remote[0];
		if (!match?.id) {
			return false;
		}
		await upsertLocalArrMedia(
			opened.row.id,
			item.id,
			match.id,
			match.qualityProfileId ?? null,
			match.tags ?? [],
			match.monitored ?? true,
			match.status ?? null,
			match.hasFile ?? false,
			match.movieFile?.quality?.quality?.name ?? null,
		);
		return true;
	}

	const opened = await openSonarr();
	if (!opened) {
		return false;
	}
	const [local] = await getDb()
		.select({ id: arrMedia.id })
		.from(arrMedia)
		.where(and(eq(arrMedia.mediaId, item.id), eq(arrMedia.arrInstanceId, opened.row.id)))
		.limit(1);
	if (local) {
		return true;
	}

	let tvdbId = item.tvdbId;
	if (!tvdbId) {
		if (!await tmdb.isConfigured()) {
			return false;
		}
		const ids = await tmdb.tvExternalIds(item.tmdbId);
		tvdbId = ids.tvdb_id ?? null;
		if (tvdbId) {
			await getDb()
				.update(media)
				.set({ tvdbId, imdbId: ids.imdb_id ?? item.imdbId, updatedAt: new Date() })
				.where(eq(media.id, item.id));
		}
	}
	if (!tvdbId) {
		return false;
	}

	const remote = await opened.client.listSeries(tvdbId);
	const match = remote[0];
	if (!match?.id) {
		return false;
	}
	await upsertLocalArrMedia(
		opened.row.id,
		item.id,
		match.id,
		match.qualityProfileId ?? null,
		match.tags ?? [],
		match.monitored ?? true,
		match.status ?? null,
		(match.statistics?.episodeFileCount ?? 0) > 0,
		null,
	);
	return true;
}
