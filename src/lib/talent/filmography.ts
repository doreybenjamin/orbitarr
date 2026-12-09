import { and, eq, notInArray, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { mediaCredits, talentFollows, talentRoles, talents } from '../db/schema';
import { enqueueJob } from '../jobs/queue';
import { upsertMediaStubs } from '../media/store';
import { chunk } from '../parse';
import { logger } from '../server/logger';
import { tmdb, type TmdbPerson } from '../tmdb/client';
import { parseCombinedCredits } from '../tmdb/credits';
import { roleFromCredit, roleFromDepartment } from './roles';

const TALENT_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** 8a3f10a defer-SSR window — talents marked synced here may only have stub credits. */
const DEFER_SSR_SYNC_FROM = new Date('2026-08-23T13:00:00.000Z');
const DEFER_SSR_SYNC_UNTIL = new Date('2026-08-23T22:00:00.000Z');
const DEFER_SSR_MIN_STORED_CREDITS = 5;

type TalentRow = typeof talents.$inferSelect;

export async function persistTalentFilmography(args: {
	talent: Pick<TalentRow, 'id' | 'tmdbId'>;
	details?: TmdbPerson | null;
	creditsPayload?: {
		cast?: Array<Record<string, unknown>>;
		crew?: Array<Record<string, unknown>>;
	};
	enqueueFollowup: boolean;
}): Promise<number> {
	const creditsPayload = args.creditsPayload ?? (await tmdb.personCombinedCredits(args.talent.tmdbId));
	const credits = parseCombinedCredits(creditsPayload);
	const mediaIds = await upsertMediaStubs(
		credits.map((credit) => ({
			type: credit.mediaType,
			tmdbId: credit.tmdbId,
			title: credit.title,
			originalTitle: credit.originalTitle,
			overview: credit.overview,
			posterPath: credit.posterPath,
			backdropPath: credit.backdropPath,
			releaseDate: credit.releaseDate,
			firstAirDate: credit.firstAirDate,
			voteAverage: credit.voteAverage,
		})),
	);

	const db = getDb();

	const creditRows = [];
	const roles = new Set(
		args.details && roleFromDepartment(args.details.known_for_department)
			? [roleFromDepartment(args.details.known_for_department)!]
			: [],
	);
	for (const credit of credits) {
		const mediaId = mediaIds.get(`${credit.mediaType}:${credit.tmdbId}`);
		if (!mediaId) {
			continue;
		}
		creditRows.push({
			mediaId,
			talentId: args.talent.id,
			creditType: credit.creditType,
			department: credit.department,
			job: credit.job,
			character: credit.character,
			order: credit.order,
		});
		roles.add(roleFromCredit(credit.creditType, credit.department, credit.job));
	}

	const unique = new Map<string, (typeof creditRows)[number]>();
	for (const row of creditRows) {
		unique.set(`${row.mediaId}:${row.creditType}:${row.job}:${row.character}`, row);
	}
	const rows = [...unique.values()];
	const upsertedIds: string[] = [];
	if (rows.length > 0) {
		for (const group of chunk(rows, 80)) {
			const returned = await db
				.insert(mediaCredits)
				.values(group)
				.onConflictDoUpdate({
					target: [
						mediaCredits.mediaId,
						mediaCredits.talentId,
						mediaCredits.creditType,
						mediaCredits.job,
						mediaCredits.character,
					],
					set: {
						department: sql`excluded.department`,
						order: sql`excluded."order"`,
					},
				})
				.returning({ id: mediaCredits.id });
			upsertedIds.push(...returned.map((row) => row.id));
		}
	}
	if (upsertedIds.length > 0) {
		await db
			.delete(mediaCredits)
			.where(and(eq(mediaCredits.talentId, args.talent.id), notInArray(mediaCredits.id, upsertedIds)));
	} else {
		await db.delete(mediaCredits).where(eq(mediaCredits.talentId, args.talent.id));
	}

	await db.delete(talentRoles).where(eq(talentRoles.talentId, args.talent.id));
	if (roles.size > 0) {
		await db.insert(talentRoles).values(
			[...roles].map((roleType) => ({
				talentId: args.talent.id,
				roleType,
			})),
		);
	}

	const now = new Date();
	const personUpdate = args.details
		? {
				name: args.details.name,
				biography: args.details.biography ?? null,
				profilePath: args.details.profile_path ?? null,
				knownForDepartment: args.details.known_for_department ?? null,
				birthday: args.details.birthday ?? null,
				deathday: args.details.deathday ?? null,
				placeOfBirth: args.details.place_of_birth ?? null,
				nextSyncAt: new Date(now.getTime() + TALENT_SYNC_INTERVAL_MS),
			}
		: {};

	await db
		.update(talents)
		.set({
			...personUpdate,
			lastSyncedAt: now,
			updatedAt: now,
		})
		.where(eq(talents.id, args.talent.id));

	if (args.enqueueFollowup) {
		const [follow] = await db
			.select({ id: talentFollows.id })
			.from(talentFollows)
			.where(eq(talentFollows.talentId, args.talent.id))
			.limit(1);
		await enqueueJob({ jobType: 'sync_media', entityType: 'media', entityId: 'stale' });
		if (follow) {
			await enqueueJob({ jobType: 'calculate_recommendations', entityType: 'talent', entityId: args.talent.id });
			await enqueueJob({ jobType: 'discover_projects', entityType: 'talent', entityId: args.talent.id });
		}
	}

	logger.info(
		{ talentId: args.talent.id, tmdbId: args.talent.tmdbId, credits: creditRows.length },
		'talent filmography persisted',
	);
	return creditRows.length;
}

async function talentFilmographyLooksIncomplete(
	talent: Pick<TalentRow, 'id' | 'lastSyncedAt'>,
): Promise<boolean> {
	if (!talent.lastSyncedAt) {
		return true;
	}
	const syncedAt = talent.lastSyncedAt;
	if (syncedAt < DEFER_SSR_SYNC_FROM || syncedAt >= DEFER_SSR_SYNC_UNTIL) {
		return false;
	}
	const [row] = await getDb()
		.select({ count: sql<number>`cast(count(distinct ${mediaCredits.mediaId}) as int)` })
		.from(mediaCredits)
		.where(eq(mediaCredits.talentId, talent.id));
	return (row?.count ?? 0) < DEFER_SSR_MIN_STORED_CREDITS;
}

export async function ensureTalentFilmographyLoaded(
	talent: Pick<TalentRow, 'id' | 'tmdbId' | 'lastSyncedAt'>,
): Promise<'ready' | 'pending' | 'failed'> {
	if (!(await talentFilmographyLooksIncomplete(talent))) {
		return 'ready';
	}
	if (!await tmdb.isConfigured()) {
		return 'failed';
	}
	try {
		const [details, creditsPayload] = await Promise.all([
			tmdb.personDetails(talent.tmdbId),
			tmdb.personCombinedCredits(talent.tmdbId),
		]);
		await persistTalentFilmography({
			talent,
			details,
			creditsPayload,
			enqueueFollowup: true,
		});
		return 'ready';
	} catch (error) {
		logger.warn(
			{ talentId: talent.id, tmdbId: talent.tmdbId, err: error },
			'talent filmography inline sync failed; enqueueing worker',
		);
		try {
			await enqueueJob({ jobType: 'sync_talent', entityType: 'talent', entityId: talent.id });
			return 'pending';
		} catch (enqueueError) {
			logger.warn(
				{ talentId: talent.id, err: enqueueError },
				'talent filmography sync enqueue failed',
			);
			return 'failed';
		}
	}
}

export async function enqueueTalentSyncIfNeeded(
	talent: Pick<TalentRow, 'id' | 'lastSyncedAt'>,
): Promise<boolean> {
	if (talent.lastSyncedAt) {
		return false;
	}
	await enqueueJob({ jobType: 'sync_talent', entityType: 'talent', entityId: talent.id });
	return true;
}
