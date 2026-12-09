import { addMovieToRadarr, addSeriesToSonarr } from '../../arr/mutate';
import type { ArrKind } from '../../arr/public';
import { JobError } from '../errors';
import type { ClaimedJob } from '../runner';

export async function runAddToArr(type: ArrKind, job: ClaimedJob): Promise<void> {
	if (!job.entityId) {
		throw new JobError('Add job is missing media id', false, 400);
	}
	if (type === 'radarr') {
		await addMovieToRadarr(job.entityId);
		return;
	}
	await addSeriesToSonarr(job.entityId);
}
