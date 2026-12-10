import { eq, isNull, or, lte, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { arrInstances, media, talentFollows, talents } from '../db/schema';
import { logger } from '../server/logger';
import { enqueueJob } from './queue';
import { claimNextJob, executeJob, reclaimStaleJobs, releaseJob } from './runner';
import { ensureTrendingFresh } from '../tmdb/trending';

/** Time budget for a tick run inside an HTTP request ("Sync now"), leaving headroom for the response. */
export const SYNC_BUDGET_MS = 42_000;
const MIN_REMAINING_MS = 5_000;
/** Do not re-enqueue full Arr library sync more often than this (unless forceArrSync). */
export const ARR_LIBRARY_SYNC_TTL_MS = 20 * 60 * 1000;

async function clearObsoleteJobFailures(): Promise<void> {
	const result = await getDb().execute(sql`
		UPDATE sync_jobs
		SET status = 'succeeded',
			error = null,
			completed_at = coalesce(completed_at, now())
		WHERE status = 'failed'
		  AND (
				error IN ('Followed talent not found', 'Follow not found')
				OR (job_type = 'sync_media' AND error = 'TMDb request failed (404)')
			)
	`);
	const rowCount =
		typeof result === 'object' && result && 'count' in result
			? Number((result as { count?: number }).count ?? 0)
			: 0;
	if (rowCount > 0) {
		logger.info({ cleared: rowCount }, 'cleared obsolete job failures');
	}
}

export async function enqueueDueWork(options: { forceArrSync?: boolean } = {}): Promise<void> {
	const db = getDb();
	const instances = await db.select().from(arrInstances);
	const now = Date.now();
	for (const instance of instances) {
		if (!instance.enabled) continue;
		const lastAt = instance.lastLibrarySyncedAt?.getTime() ?? 0;
		const due = options.forceArrSync || !lastAt || now - lastAt >= ARR_LIBRARY_SYNC_TTL_MS;
		if (!due) {
			continue;
		}
		await enqueueJob({
			jobType: instance.type === 'radarr' ? 'sync_radarr' : 'sync_sonarr',
			entityType: 'arr',
			entityId: instance.id,
		});
	}

	const dueTalents = await db
		.select({ id: talents.id })
		.from(talents)
		.innerJoin(talentFollows, eq(talentFollows.talentId, talents.id))
		.where(or(isNull(talents.nextSyncAt), lte(talents.nextSyncAt, new Date())))
		.limit(25);

	for (const talent of dueTalents) {
		await enqueueJob({ jobType: 'sync_talent', entityType: 'talent', entityId: talent.id });
	}

	const staleMedia = await db
		.select({ id: media.id })
		.from(media)
		.where(or(isNull(media.lastSyncedAt), isNull(media.voteAverage)))
		.limit(1);
	if (staleMedia[0]) {
		await enqueueJob({ jobType: 'sync_media', entityType: 'media', entityId: 'stale' });
	}

	try {
		await ensureTrendingFresh();
	} catch (error) {
		logger.warn({ err: error }, 'trending refresh during tick skipped');
	}
}

export async function runSyncTick(options: {
	budgetMs?: number;
	source: string;
	forceArrSync?: boolean;
	/** Stops claiming new jobs once aborted. */
	signal?: AbortSignal;
	/** Called with the job about to run, then with null when it is done. */
	onJob?: (jobId: string | null) => void;
}) {
	const started = Date.now();
	const budgetMs = options.budgetMs ?? SYNC_BUDGET_MS;
	await reclaimStaleJobs();
	await clearObsoleteJobFailures();
	await enqueueDueWork({ forceArrSync: options.forceArrSync });

	let processed = 0;
	let succeeded = 0;
	let failed = 0;
	let retried = 0;

	while (!options.signal?.aborted && Date.now() - started < budgetMs) {
		const remaining = budgetMs - (Date.now() - started);
		if (remaining < MIN_REMAINING_MS) {
			break;
		}
		const job = await claimNextJob();
		if (!job) {
			break;
		}
		if (budgetMs - (Date.now() - started) < MIN_REMAINING_MS) {
			await releaseJob(job.id);
			break;
		}
		options.onJob?.(job.id);
		const result = await executeJob(job);
		options.onJob?.(null);
		processed += 1;
		if (result === 'succeeded') succeeded += 1;
		else if (result === 'failed') failed += 1;
		else retried += 1;
	}

	const durationMs = Date.now() - started;
	logger.info(
		{ source: options.source, processed, succeeded, failed, retried, durationMs },
		'sync tick finished',
	);
	return { processed, succeeded, failed, retried, durationMs };
}
