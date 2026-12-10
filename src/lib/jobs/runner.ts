import { eq, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { syncJobs } from '../db/schema';
import { ArrError } from '../arr/http';
import { logger } from '../server/logger';
import { TmdbError } from '../tmdb/client';
import { isRetryableError, JobError } from './errors';
import { runAddToArr } from './handlers/add-arr';
import { runDiscoverProjects } from './handlers/discover';
import { runCalculateRecommendations } from './handlers/recommend';
import { runSyncArr } from './handlers/sync-arr';
import { runSyncMedia } from './handlers/sync-media';
import { runSyncTalent } from './handlers/sync-talent';
import type { JobType } from './queue';

const MAX_ATTEMPTS = 5;

export type ClaimedJob = {
	id: string;
	jobType: JobType;
	entityType: string | null;
	entityId: string | null;
	attempts: number;
};

const handlers: Record<JobType, (job: ClaimedJob) => Promise<void>> = {
	sync_radarr: (job) => runSyncArr('radarr', job),
	sync_sonarr: (job) => runSyncArr('sonarr', job),
	sync_talent: runSyncTalent,
	sync_media: runSyncMedia,
	discover_projects: runDiscoverProjects,
	calculate_recommendations: runCalculateRecommendations,
	apply_follow_preferences: runCalculateRecommendations,
	add_to_radarr: (job) => runAddToArr('radarr', job),
	add_to_sonarr: (job) => runAddToArr('sonarr', job),
};

function asClaimedJob(row: Record<string, unknown>): ClaimedJob | null {
	const id = typeof row.id === 'string' ? row.id : null;
	const jobType = typeof row.job_type === 'string' ? row.job_type : null;
	if (!id || !jobType || !(jobType in handlers)) {
		return null;
	}
	return {
		id,
		jobType: jobType as JobType,
		entityType: typeof row.entity_type === 'string' ? row.entity_type : null,
		entityId: typeof row.entity_id === 'string' ? row.entity_id : null,
		attempts: typeof row.attempts === 'number' ? row.attempts : Number(row.attempts ?? 0),
	};
}

export async function reclaimStaleJobs(): Promise<void> {
	await getDb().execute(sql`
		UPDATE sync_jobs
		SET status = 'queued', started_at = null, error = 'Reclaimed stale running job'
		WHERE status = 'running'
		  AND started_at < now() - interval '10 minutes'
	`);
}

function firstRow(result: unknown): Record<string, unknown> | null {
	if (Array.isArray(result) && result[0] && typeof result[0] === 'object') {
		return result[0] as Record<string, unknown>;
	}
	if (result && typeof result === 'object' && 'rows' in result) {
		const rows = (result as { rows: unknown }).rows;
		if (Array.isArray(rows) && rows[0] && typeof rows[0] === 'object') {
			return rows[0] as Record<string, unknown>;
		}
	}
	return null;
}

export async function claimNextJob(): Promise<ClaimedJob | null> {
	const result = await getDb().transaction(async (tx) => {
		// The worker and "Sync now" claim concurrently. One claimer at a time, so that the check
		// for a running twin below sees what the previous one took.
		await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('sync_jobs_claim'))`);
		return tx.execute(sql`
		UPDATE sync_jobs AS j
		SET status = 'running',
			started_at = now(),
			attempts = j.attempts + 1
		WHERE j.id = (
			SELECT s.id FROM sync_jobs AS s
			WHERE s.status = 'queued' AND s.scheduled_at <= now()
				AND NOT EXISTS (
					SELECT 1 FROM sync_jobs AS r
					WHERE r.status = 'running'
						AND r.job_type = s.job_type
						AND r.entity_type IS NOT DISTINCT FROM s.entity_type
						AND r.entity_id IS NOT DISTINCT FROM s.entity_id
				)
			ORDER BY
				CASE s.job_type
					WHEN 'sync_radarr' THEN 1
					WHEN 'sync_sonarr' THEN 2
					WHEN 'sync_talent' THEN 3
					WHEN 'sync_media' THEN 4
					WHEN 'calculate_recommendations' THEN 5
					WHEN 'discover_projects' THEN 6
					WHEN 'apply_follow_preferences' THEN 7
					WHEN 'add_to_radarr' THEN 8
					WHEN 'add_to_sonarr' THEN 9
					ELSE 10
				END,
				s.scheduled_at
			LIMIT 1
			FOR UPDATE SKIP LOCKED
		)
		RETURNING j.id, j.job_type, j.entity_type, j.entity_id, j.attempts
		`);
	});

	const row = firstRow(result);
	return row ? asClaimedJob(row) : null;
}

export async function releaseJob(id: string): Promise<void> {
	await getDb()
		.update(syncJobs)
		.set({ status: 'queued', startedAt: null })
		.where(eq(syncJobs.id, id));
}

export async function executeJob(job: ClaimedJob): Promise<'succeeded' | 'failed' | 'retry'> {
	const started = Date.now();
	try {
		await handlers[job.jobType](job);
		await getDb()
			.update(syncJobs)
			.set({
				status: 'succeeded',
				completedAt: new Date(),
				error: null,
			})
			.where(eq(syncJobs.id, job.id));
		logger.info(
			{ jobType: job.jobType, entityId: job.entityId, durationMs: Date.now() - started },
			'job succeeded',
		);
		return 'succeeded';
	} catch (error) {
		const message = error instanceof Error ? error.message : 'Unknown job error';
		const retryable = isRetryableError(error);
		const failedPermanently = !retryable || job.attempts >= MAX_ATTEMPTS;
		const backoffMinutes = Math.min(60, 2 ** job.attempts);

		if (error instanceof ArrError || error instanceof TmdbError || error instanceof JobError) {
			logger.warn(
				{ jobType: job.jobType, entityId: job.entityId, status: 'status' in error ? error.status : undefined },
				'job failed',
			);
		} else {
			logger.error({ jobType: job.jobType, entityId: job.entityId, err: error }, 'job failed unexpectedly');
		}

		await getDb()
			.update(syncJobs)
			.set({
				status: failedPermanently ? 'failed' : 'queued',
				completedAt: failedPermanently ? new Date() : null,
				scheduledAt: failedPermanently ? new Date() : new Date(Date.now() + backoffMinutes * 60_000),
				startedAt: null,
				error: message,
			})
			.where(eq(syncJobs.id, job.id));

		return failedPermanently ? 'failed' : 'retry';
	}
}
