import { and, eq, inArray } from 'drizzle-orm';
import { recordActivity } from '../../activity';
import { getDb } from '../../db/client';
import { arrMedia, hiddenMedia, media, mediaCredits, talentFollows, talents } from '../../db/schema';
import { logger } from '../../server/logger';
import { creditMatchesAutomation } from '../../talent/roles';
import { JobError } from '../errors';
import type { ClaimedJob } from '../runner';

export async function runDiscoverProjects(job: ClaimedJob): Promise<void> {
	if (!job.entityId) {
		throw new JobError('Discover job is missing talent id', false, 400);
	}

	const [talent] = await getDb().select().from(talents).where(eq(talents.id, job.entityId)).limit(1);
	const [follow] = await getDb()
		.select()
		.from(talentFollows)
		.where(eq(talentFollows.talentId, job.entityId))
		.limit(1);
	if (!talent || !follow) {
		logger.info({ entityId: job.entityId, talentFound: Boolean(talent) }, 'discover skipped — talent not followed');
		return;
	}

	const types: Array<'movie' | 'series'> = [];
	if (follow.followMovies) types.push('movie');
	if (follow.followSeries) types.push('series');
	if (types.length === 0) {
		return;
	}

	const credited = await getDb()
		.select({
			mediaId: media.id,
			type: media.type,
			title: media.title,
			tmdbId: media.tmdbId,
			creditType: mediaCredits.creditType,
			department: mediaCredits.department,
			job: mediaCredits.job,
		})
		.from(mediaCredits)
		.innerJoin(media, eq(media.id, mediaCredits.mediaId))
		.where(and(eq(mediaCredits.talentId, talent.id), inArray(media.type, types)));

	const unique = new Map<string, (typeof credited)[number]>();
	for (const row of credited) {
		if (!creditMatchesAutomation(follow.automationRoleTypes, row)) {
			continue;
		}
		unique.set(row.mediaId, row);
	}
	const items = [...unique.values()];
	if (items.length === 0) {
		return;
	}

	const present = await getDb()
		.select({ mediaId: arrMedia.mediaId })
		.from(arrMedia)
		.where(inArray(arrMedia.mediaId, items.map((item) => item.mediaId)));
	const inArr = new Set(present.map((row) => row.mediaId));
	const hiddenRows =
		items.length === 0
			? []
			: await getDb()
					.select({ mediaId: hiddenMedia.mediaId })
					.from(hiddenMedia)
					.where(inArray(hiddenMedia.mediaId, items.map((item) => item.mediaId)));
	const hidden = new Set(hiddenRows.map((row) => row.mediaId));

	const missing = items.filter((item) => !inArr.has(item.mediaId) && !hidden.has(item.mediaId));
	const sample = missing.slice(0, 10).map((item) => ({ title: item.title, tmdbId: item.tmdbId, type: item.type }));

	// Orbitarr never pushes titles to Radarr/Sonarr on its own. Discovery only
	// records which followed-talent titles are still missing so the UI can
	// surface them; adding to *arr happens exclusively via the manual button.
	await recordActivity({
		action: 'projects_discovered',
		entityType: 'talent',
		entityId: talent.id,
		detail: {
			name: talent.name,
			tmdbId: talent.tmdbId,
			missing: missing.length,
			sample,
		},
	});

	logger.info({ talentId: talent.id, missing: missing.length }, 'projects discovered (no auto-add)');
}
