import { eq } from 'drizzle-orm';
import { getDb } from '../../db/client';
import { talents } from '../../db/schema';
import { persistTalentFilmography } from '../../talent/filmography';
import { tmdb } from '../../tmdb/client';
import { JobError } from '../errors';
import type { ClaimedJob } from '../runner';

export async function runSyncTalent(job: ClaimedJob): Promise<void> {
	if (!job.entityId) {
		throw new JobError('Talent job is missing entity id', false, 400);
	}

	const [talent] = await getDb().select().from(talents).where(eq(talents.id, job.entityId)).limit(1);
	if (!talent) {
		throw new JobError('Talent not found', false, 400);
	}

	const [details, creditsPayload] = await Promise.all([
		tmdb.personDetails(talent.tmdbId),
		tmdb.personCombinedCredits(talent.tmdbId),
	]);
	if (details.id !== talent.tmdbId) {
		throw new JobError('TMDb returned a different person', false, 400);
	}

	await persistTalentFilmography({
		talent,
		details,
		creditsPayload,
		enqueueFollowup: true,
	});
}
