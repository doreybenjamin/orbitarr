import { isNull, or, sql } from 'drizzle-orm';
import { getDb } from '../../db/client';
import { media } from '../../db/schema';
import { ensureMediaDetails, isTmdbNotFound, markMediaUnavailable } from '../../media/hydrate';
import { logger } from '../../server/logger';
import { enqueueJob } from '../queue';
import type { ClaimedJob } from '../runner';

const MEDIA_SYNC_BATCH = 12;
const MEDIA_SYNC_BUDGET_MS = 20_000;

const mediaNeedsSync = or(isNull(media.lastSyncedAt), isNull(media.voteAverage));

/**
 * A batch that synced nothing (no TMDb key, only unavailable titles) would be queued again
 * immediately, forever. The next tick retries those titles instead.
 */
export function shouldQueueNextBatch(synced: number, hasRemaining: boolean): boolean {
	return hasRemaining && synced > 0;
}

export async function runSyncMedia(_job: ClaimedJob): Promise<void> {
	const stale = await getDb()
		.select()
		.from(media)
		.where(mediaNeedsSync)
		.orderBy(
			sql`(${media.lastSyncedAt} is null) desc`,
			sql`(${media.voteAverage} is null) desc`,
			sql`(${media.posterPath} is null) desc`,
			media.updatedAt,
		)
		.limit(MEDIA_SYNC_BATCH);

	const deadline = Date.now() + MEDIA_SYNC_BUDGET_MS;
	let synced = 0;
	for (const item of stale) {
		if (Date.now() >= deadline) {
			break;
		}
		try {
			if (await ensureMediaDetails(item, { enrich: true })) {
				synced += 1;
			}
		} catch (error) {
			if (isTmdbNotFound(error)) {
				await markMediaUnavailable(item);
				continue;
			}
			throw error;
		}
	}

	const remaining = await getDb()
		.select({ id: media.id })
		.from(media)
		.where(mediaNeedsSync)
		.limit(1);
	if (shouldQueueNextBatch(synced, remaining.length > 0)) {
		await enqueueJob({ jobType: 'sync_media', entityType: 'media', entityId: 'stale' });
	}

	logger.info({ synced, scanned: stale.length, remaining: remaining.length > 0 }, 'media details synced');
}
