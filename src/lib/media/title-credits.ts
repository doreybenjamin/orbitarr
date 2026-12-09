import { eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { media, mediaCredits, talents } from '../db/schema';
import { chunk } from '../parse';
import { logger } from '../server/logger';
import { tmdb } from '../tmdb/client';
import { selectTitleCredits, type TitlePersonCredit } from '../tmdb/credits';
import { isTmdbNotFound, markMediaUnavailable } from './hydrate';
import { TALENT_ROLE_LABELS, roleFromCredit, type TalentRoleType } from '../talent/roles';

type MediaRow = typeof media.$inferSelect;

/** Cast limit raised 24 → 80; re-sync title credits older than this once. */
export const CREDITS_RESYNC_AFTER = new Date('2026-08-20T08:00:00.000Z');

export async function upsertTalentStubs(
	people: Array<{ tmdbId: number; name: string; profilePath: string | null }>,
): Promise<Map<number, string>> {
	const unique = new Map<number, { tmdbId: number; name: string; profilePath: string | null }>();
	for (const person of people) {
		if (person.tmdbId > 0 && person.name) {
			unique.set(person.tmdbId, person);
		}
	}
	const items = [...unique.values()];
	if (items.length === 0) {
		return new Map();
	}

	const db = getDb();
	const now = new Date();
	for (const group of chunk(items, 80)) {
		await db
			.insert(talents)
			.values(
				group.map((person) => ({
					tmdbId: person.tmdbId,
					name: person.name,
					profilePath: person.profilePath,
					updatedAt: now,
				})),
			)
			.onConflictDoUpdate({
				target: talents.tmdbId,
				set: {
					name: sql`excluded.name`,
					profilePath: sql`COALESCE(excluded.profile_path, "talents"."profile_path")`,
					updatedAt: now,
				},
			});
	}

	const map = new Map<number, string>();
	for (const group of chunk(items, 200)) {
		const rows = await db
			.select({ id: talents.id, tmdbId: talents.tmdbId })
			.from(talents)
			.where(
				inArray(
					talents.tmdbId,
					group.map((person) => person.tmdbId),
				),
			);
		for (const row of rows) {
			map.set(row.tmdbId, row.id);
		}
	}
	return map;
}

export async function fetchSeriesCreatedBy(tmdbId: number): Promise<Array<Record<string, unknown>>> {
	if (!await tmdb.isConfigured()) {
		return [];
	}
	try {
		const details = await tmdb.tvDetails(tmdbId);
		return details.created_by ?? [];
	} catch (error) {
		logger.warn({ tmdbId, err: error }, 'series created_by fetch skipped');
		return [];
	}
}

async function resolveCreatedBy(
	item: MediaRow,
	createdBy: Array<Record<string, unknown>>,
): Promise<Array<Record<string, unknown>>> {
	if (item.type !== 'series' || createdBy.length > 0) {
		return createdBy;
	}
	return fetchSeriesCreatedBy(item.tmdbId);
}

function hasHeadlineCrewRole(
	credits: Array<{ creditType: 'cast' | 'crew'; department: string | null; job: string | null }>,
	role: TalentRoleType,
): boolean {
	return credits.some(
		(credit) =>
			credit.creditType === 'crew' && roleFromCredit(credit.creditType, credit.department, credit.job) === role,
	);
}

export function missingHeadlineCrewRoles(
	item: MediaRow,
	credits: Array<{ creditType: 'cast' | 'crew'; department: string | null; job: string | null }>,
): boolean {
	if (item.type === 'movie') {
		return !hasHeadlineCrewRole(credits, 'director');
	}
	return !hasHeadlineCrewRole(credits, 'creator') && !hasHeadlineCrewRole(credits, 'director');
}

export async function persistTitleCredits(item: MediaRow, credits: TitlePersonCredit[]): Promise<void> {
	if (credits.length === 0) {
		return;
	}
	const talentIds = await upsertTalentStubs(credits);
	const rows = credits.flatMap((credit) => {
		const talentId = talentIds.get(credit.tmdbId);
		return talentId
			? [
					{
						mediaId: item.id,
						talentId,
						creditType: credit.creditType,
						department: credit.department,
						job: credit.job,
						character: credit.character,
						order: credit.order,
					},
				]
			: [];
	});
	if (rows.length === 0) {
		return;
	}

	const db = getDb();
	for (const group of chunk(rows, 80)) {
		await db.insert(mediaCredits).values(group).onConflictDoNothing({
			target: [
				mediaCredits.mediaId,
				mediaCredits.talentId,
				mediaCredits.creditType,
				mediaCredits.job,
				mediaCredits.character,
			],
		});
	}
}

export async function ensureTitleCredits(
	item: MediaRow,
	createdBy: Array<Record<string, unknown>> = [],
	options?: { force?: boolean },
): Promise<boolean> {
	if (
		!options?.force &&
		item.creditsSyncedAt &&
		item.creditsSyncedAt >= CREDITS_RESYNC_AFTER
	) {
		return false;
	}
	if (!await tmdb.isConfigured()) {
		return false;
	}

	try {
		const resolvedCreatedBy = await resolveCreatedBy(item, createdBy);
		const payload =
			item.type === 'movie' ? await tmdb.movieCredits(item.tmdbId) : await tmdb.tvCredits(item.tmdbId);
		const credits = selectTitleCredits({ cast: payload.cast ?? [], crew: payload.crew ?? [] }, resolvedCreatedBy);
		await persistTitleCredits(item, credits);
		const now = new Date();
		await getDb()
			.update(media)
			.set({ creditsSyncedAt: now, updatedAt: now })
			.where(eq(media.id, item.id));
		logger.info({ mediaId: item.id, tmdbId: item.tmdbId, credits: credits.length }, 'title credits cached');
		return true;
	} catch (error) {
		if (isTmdbNotFound(error)) {
			await markMediaUnavailable(item);
			return false;
		}
		throw error;
	}
}

export async function ensureTitleCreditsIfMissing(
	item: MediaRow,
	createdBy: Array<Record<string, unknown>> = [],
): Promise<boolean> {
	const db = getDb();
	const [row] = await db
		.select({ count: sql<number>`cast(count(*) as int)` })
		.from(mediaCredits)
		.where(eq(mediaCredits.mediaId, item.id));

	const resolvedCreatedBy = await resolveCreatedBy(item, createdBy);

	if ((row?.count ?? 0) === 0) {
		return ensureTitleCredits(item, resolvedCreatedBy, { force: true });
	}

	const storedCredits = await db
		.select({
			creditType: mediaCredits.creditType,
			department: mediaCredits.department,
			job: mediaCredits.job,
		})
		.from(mediaCredits)
		.where(eq(mediaCredits.mediaId, item.id));

	if (missingHeadlineCrewRoles(item, storedCredits)) {
		return ensureTitleCredits(item, resolvedCreatedBy, { force: true });
	}
	return false;
}

const HEADLINE_ROLES = [
	'director',
	'creator',
	'cinematographer',
	'writer',
	'composer',
	'editor',
] as const;

export function uniqueCreditsByTalent<
	T extends {
		talent: { tmdbId: number };
		job: string | null;
		character: string | null;
	},
>(credits: T[]): T[] {
	const unique = new Map<number, T>();
	for (const credit of credits) {
		const current = unique.get(credit.talent.tmdbId);
		if (!current) {
			unique.set(credit.talent.tmdbId, credit);
			continue;
		}
		const jobs = [...new Set([current.job, credit.job].filter((item): item is string => Boolean(item)))];
		const chars = [
			...new Set([current.character, credit.character].filter((item): item is string => Boolean(item))),
		];
		unique.set(credit.talent.tmdbId, {
			...current,
			job: jobs.join(', ') || current.job,
			character: chars.join(' / ') || current.character,
		});
	}
	return [...unique.values()];
}

export function headlineCrew(
	credits: Array<{
		creditType: 'cast' | 'crew';
		job: string | null;
		department: string | null;
		talent: { name: string; tmdbId: number };
	}>,
): Array<{ label: string; people: Array<{ name: string; tmdbId: number }> }> {
	const buckets = new Map<string, Map<number, { name: string; tmdbId: number }>>();
	for (const credit of credits) {
		if (credit.creditType !== 'crew') {
			continue;
		}
		const role = roleFromCredit(credit.creditType, credit.department, credit.job);
		if (!(HEADLINE_ROLES as readonly string[]).includes(role)) {
			continue;
		}
		const bucket = buckets.get(role) ?? new Map();
		if (!bucket.has(credit.talent.tmdbId)) {
			bucket.set(credit.talent.tmdbId, {
				name: credit.talent.name,
				tmdbId: credit.talent.tmdbId,
			});
		}
		buckets.set(role, bucket);
	}
	return HEADLINE_ROLES.flatMap((role) => {
		const people = buckets.get(role);
		return people && people.size > 0
			? [{ label: TALENT_ROLE_LABELS[role], people: [...people.values()] }]
			: [];
	});
}
