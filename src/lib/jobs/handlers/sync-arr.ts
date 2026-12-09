import { syncRadarrLibrary, syncSonarrLibrary } from '../../arr/library';
import type { ArrKind } from '../../arr/public';
import { JobError } from '../errors';
import type { ClaimedJob } from '../runner';

export async function runSyncArr(type: ArrKind, job: ClaimedJob): Promise<void> {
	if (job.entityType !== 'arr') {
		throw new JobError('Invalid arr sync job', false, 400);
	}
	if (type === 'radarr') {
		await syncRadarrLibrary();
		return;
	}
	await syncSonarrLibrary();
}
