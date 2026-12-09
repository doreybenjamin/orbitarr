import { eq, inArray } from 'drizzle-orm';
import { getDb } from '../../db/client';
import { arrMedia, arrQualityProfiles, arrTags, media, mediaCredits, talentFollows } from '../../db/schema';
import { calculateRecommendedProfile, type ProfileCount, type TagCount } from '../../recommend/engine';
import { logger } from '../../server/logger';
import { JobError } from '../errors';
import type { ClaimedJob } from '../runner';

function tallyProfiles(
	rows: Array<{ profileId: string | null; profileName: string | null; hasFile: boolean }>,
): { profiles: ProfileCount[]; usedHasFile: boolean } {
	const withFile = rows.filter((row) => row.hasFile && row.profileId && row.profileName);
	const source = withFile.length > 0 ? withFile : rows.filter((row) => row.profileId && row.profileName);
	const map = new Map<string, ProfileCount>();
	for (const row of source) {
		if (!row.profileId || !row.profileName) continue;
		const current = map.get(row.profileId);
		if (current) {
			current.count += 1;
		} else {
			map.set(row.profileId, { profileId: row.profileId, profileName: row.profileName, count: 1 });
		}
	}
	return { profiles: [...map.values()], usedHasFile: withFile.length > 0 };
}

function tallyTags(
	rows: Array<{ tags: number[]; hasFile: boolean }>,
	tagByExternal: Map<number, { id: string; label: string }>,
): { tags: TagCount[]; titleCount: number } {
	const withFile = rows.filter((row) => row.hasFile);
	const source = withFile.length > 0 ? withFile : rows;
	const map = new Map<string, TagCount>();
	for (const row of source) {
		for (const externalId of row.tags) {
			const tag = tagByExternal.get(externalId);
			if (!tag) continue;
			const current = map.get(tag.id);
			if (current) {
				current.count += 1;
			} else {
				map.set(tag.id, { tagId: tag.id, label: tag.label, count: 1 });
			}
		}
	}
	return { tags: [...map.values()], titleCount: source.length };
}

export async function runCalculateRecommendations(job: ClaimedJob): Promise<void> {
	if (!job.entityId) {
		throw new JobError('Recommendation job is missing talent id', false, 400);
	}

	const [follow] = await getDb()
		.select()
		.from(talentFollows)
		.where(eq(talentFollows.talentId, job.entityId))
		.limit(1);
	if (!follow) {
		logger.info({ entityId: job.entityId }, 'recommendations skipped — talent not followed');
		return;
	}

	const credited = await getDb()
		.select({
			mediaId: media.id,
			type: media.type,
			hasFile: arrMedia.hasFile,
			profileId: arrQualityProfiles.id,
			profileName: arrQualityProfiles.name,
			tags: arrMedia.tags,
			arrInstanceId: arrMedia.arrInstanceId,
		})
		.from(mediaCredits)
		.innerJoin(media, eq(media.id, mediaCredits.mediaId))
		.innerJoin(arrMedia, eq(arrMedia.mediaId, media.id))
		.leftJoin(arrQualityProfiles, eq(arrQualityProfiles.id, arrMedia.qualityProfileId))
		.where(eq(mediaCredits.talentId, job.entityId));

	const uniqueMovies = new Map<string, (typeof credited)[number]>();
	const uniqueSeries = new Map<string, (typeof credited)[number]>();
	for (const row of credited) {
		if (row.type === 'movie') {
			uniqueMovies.set(row.mediaId, row);
		} else {
			uniqueSeries.set(row.mediaId, row);
		}
	}

	const instanceIds = [...new Set(credited.map((row) => row.arrInstanceId).filter(Boolean))];
	const tagRows =
		instanceIds.length === 0
			? []
			: await getDb()
					.select({
						id: arrTags.id,
						label: arrTags.label,
						externalId: arrTags.externalId,
						arrInstanceId: arrTags.arrInstanceId,
					})
					.from(arrTags)
					.where(inArray(arrTags.arrInstanceId, instanceIds));
	const tagByExternal = new Map(tagRows.map((row) => [row.externalId, { id: row.id, label: row.label }]));

	const movies = [...uniqueMovies.values()];
	const series = [...uniqueSeries.values()];
	const movieReco = calculateRecommendedProfile(
		tallyProfiles(movies).profiles,
		tallyTags(movies, tagByExternal).tags,
		tallyTags(movies, tagByExternal).titleCount,
	);
	const seriesReco = calculateRecommendedProfile(
		tallyProfiles(series).profiles,
		tallyTags(series, tagByExternal).tags,
		tallyTags(series, tagByExternal).titleCount,
	);

	await getDb()
		.update(talentFollows)
		.set({
			recommendedMovieQualityProfileId: movieReco.profileId,
			recommendedSeriesQualityProfileId: seriesReco.profileId,
			recommendedMovieTagIds: movieReco.tagIds,
			recommendedSeriesTagIds: seriesReco.tagIds,
			recommendationIsTieMovie: movieReco.isTie,
			recommendationIsTieSeries: seriesReco.isTie,
			recommendationCounts: {
				movie: movieReco.counts,
				series: seriesReco.counts,
				movieTags: movieReco.tagCounts,
				seriesTags: seriesReco.tagCounts,
			},
			updatedAt: new Date(),
		})
		.where(eq(talentFollows.id, follow.id));

	logger.info(
		{
			talentId: job.entityId,
			movieProfileId: movieReco.profileId,
			seriesProfileId: seriesReco.profileId,
			movieTie: movieReco.isTie,
			seriesTie: seriesReco.isTie,
		},
		'recommendations calculated',
	);
}
