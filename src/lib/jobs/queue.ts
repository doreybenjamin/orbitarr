import { and, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { syncJobs, type jobTypeEnum } from '../db/schema';

export type JobType = (typeof jobTypeEnum.enumValues)[number];

export async function enqueueJob(input: {
	jobType: JobType;
	entityType: string;
	entityId: string;
	scheduledAt?: Date;
}): Promise<string> {
	const db = getDb();
	const existing = await db
		.select({ id: syncJobs.id })
		.from(syncJobs)
		.where(
			and(
				eq(syncJobs.jobType, input.jobType),
				eq(syncJobs.status, 'queued'),
				eq(syncJobs.entityType, input.entityType),
				eq(syncJobs.entityId, input.entityId),
			),
		)
		.limit(1);

	if (existing[0]) {
		return existing[0].id;
	}

	const [created] = await db
		.insert(syncJobs)
		.values({
			jobType: input.jobType,
			entityType: input.entityType,
			entityId: input.entityId,
			scheduledAt: input.scheduledAt ?? new Date(),
		})
		.returning({ id: syncJobs.id });
	return created.id;
}
