import { eq, inArray } from 'drizzle-orm';
import { recordActivity } from '../activity';
import { getDb } from '../db/client';
import { arrInstances, arrQualityProfiles, arrTags, talentFollows, talents } from '../db/schema';
import { enqueueJob } from '../jobs/queue';
import { invalidateSuggestedCollaboratorsCache } from '../query/suggested-collaborators';
import { asBoolean, asStringArray, isUuid } from '../parse';
import { tmdb, type TmdbPerson } from '../tmdb/client';
import { defaultAutomationRoles, isTalentRoleType, type TalentRoleType } from './roles';

export { searchTalent } from '../search/service';

export type FollowPatch = {
	followMovies?: boolean;
	followSeries?: boolean;
	automationEnabled?: boolean;
	automationRoleTypes?: TalentRoleType[];
	selectedMovieQualityProfileId?: string | null;
	selectedSeriesQualityProfileId?: string | null;
	selectedMovieTagIds?: string[] | null;
	selectedSeriesTagIds?: string[] | null;
};

export class FollowValidationError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'FollowValidationError';
	}
}

export async function upsertTalentFromPerson(person: TmdbPerson) {
	const db = getDb();
	const now = new Date();
	await db
		.insert(talents)
		.values({
			tmdbId: person.id,
			name: person.name,
			biography: person.biography ?? null,
			profilePath: person.profile_path ?? null,
			knownForDepartment: person.known_for_department ?? null,
			birthday: person.birthday ?? null,
			deathday: person.deathday ?? null,
			placeOfBirth: person.place_of_birth ?? null,
			updatedAt: now,
		})
		.onConflictDoUpdate({
			target: talents.tmdbId,
			set: {
				name: person.name,
				biography: person.biography ?? null,
				profilePath: person.profile_path ?? null,
				knownForDepartment: person.known_for_department ?? null,
				birthday: person.birthday ?? null,
				deathday: person.deathday ?? null,
				placeOfBirth: person.place_of_birth ?? null,
				updatedAt: now,
			},
		});
	const [row] = await db.select().from(talents).where(eq(talents.tmdbId, person.id)).limit(1);
	return row;
}

export async function followTalent(tmdbId: number) {
	const db = getDb();
	let talent = (await db.select().from(talents).where(eq(talents.tmdbId, tmdbId)).limit(1))[0] ?? null;
	let knownForDepartment = talent?.knownForDepartment ?? null;

	if (!talent) {
		const person = await tmdb.personDetails(tmdbId);
		if (person.id !== tmdbId) {
			throw new FollowValidationError('TMDb returned a different person');
		}
		talent = await upsertTalentFromPerson(person);
		knownForDepartment = person.known_for_department ?? null;
	}

	const existing = await db
		.select()
		.from(talentFollows)
		.where(eq(talentFollows.talentId, talent.id))
		.limit(1);
	if (existing[0]) {
		return { talent, follow: existing[0], created: false };
	}

	const [follow] = await db
		.insert(talentFollows)
		.values({
			talentId: talent.id,
			automationEnabled: false,
			automationRoleTypes: defaultAutomationRoles(knownForDepartment),
		})
		.returning();
	await enqueueJob({ jobType: 'sync_talent', entityType: 'talent', entityId: talent.id });
	await enqueueJob({ jobType: 'calculate_recommendations', entityType: 'talent', entityId: talent.id });
	await recordActivity({
		action: 'talent_followed',
		entityType: 'talent',
		entityId: talent.id,
		detail: { name: talent.name, tmdbId: talent.tmdbId },
	});
	invalidateSuggestedCollaboratorsCache();
	return { talent, follow, created: true };
}

export async function unfollowTalent(talentId: string) {
	const db = getDb();
	const [follow] = await db.select().from(talentFollows).where(eq(talentFollows.talentId, talentId)).limit(1);
	if (!follow) {
		return false;
	}
	await db.delete(talentFollows).where(eq(talentFollows.id, follow.id));
	await recordActivity({
		action: 'talent_unfollowed',
		entityType: 'talent',
		entityId: talentId,
	});
	invalidateSuggestedCollaboratorsCache();
	return true;
}

async function assertProfiles(ids: Array<string | null | undefined>, type: 'radarr' | 'sonarr') {
	const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
	if (wanted.length === 0) {
		return;
	}
	if (wanted.some((id) => !isUuid(id))) {
		throw new FollowValidationError('Invalid quality profile id');
	}
	const rows = await getDb()
		.select({ id: arrQualityProfiles.id, type: arrQualityProfiles.type })
		.from(arrQualityProfiles)
		.where(inArray(arrQualityProfiles.id, wanted));
	if (rows.length !== wanted.length || rows.some((row) => row.type !== type)) {
		throw new FollowValidationError('Quality profile does not belong to this Arr instance');
	}
}

async function assertTags(ids: string[] | null | undefined, type: 'radarr' | 'sonarr') {
	if (!ids || ids.length === 0) {
		return;
	}
	if (ids.some((id) => !isUuid(id))) {
		throw new FollowValidationError('Invalid tag id');
	}
	const rows = await getDb()
		.select({ id: arrTags.id, arrType: arrInstances.type })
		.from(arrTags)
		.innerJoin(arrInstances, eq(arrInstances.id, arrTags.arrInstanceId))
		.where(inArray(arrTags.id, ids));
	if (rows.length !== ids.length || rows.some((row) => row.arrType !== type)) {
		throw new FollowValidationError('Tag does not belong to this Arr instance');
	}
}

export async function updateFollow(talentId: string, patch: FollowPatch) {
	const db = getDb();
	const [follow] = await db.select().from(talentFollows).where(eq(talentFollows.talentId, talentId)).limit(1);
	if (!follow) {
		return null;
	}

	await assertProfiles([patch.selectedMovieQualityProfileId], 'radarr');
	await assertTags(patch.selectedMovieTagIds, 'radarr');
	await assertProfiles([patch.selectedSeriesQualityProfileId], 'sonarr');
	await assertTags(patch.selectedSeriesTagIds, 'sonarr');

	const [updated] = await db
		.update(talentFollows)
		.set({
			followMovies: patch.followMovies ?? follow.followMovies,
			followSeries: patch.followSeries ?? follow.followSeries,
			automationEnabled: patch.automationEnabled ?? follow.automationEnabled,
			automationRoleTypes: patch.automationRoleTypes ?? follow.automationRoleTypes,
			selectedMovieQualityProfileId:
				patch.selectedMovieQualityProfileId === undefined
					? follow.selectedMovieQualityProfileId
					: patch.selectedMovieQualityProfileId,
			selectedSeriesQualityProfileId:
				patch.selectedSeriesQualityProfileId === undefined
					? follow.selectedSeriesQualityProfileId
					: patch.selectedSeriesQualityProfileId,
			selectedMovieTagIds:
				patch.selectedMovieTagIds === undefined ? follow.selectedMovieTagIds : patch.selectedMovieTagIds,
			selectedSeriesTagIds:
				patch.selectedSeriesTagIds === undefined ? follow.selectedSeriesTagIds : patch.selectedSeriesTagIds,
			updatedAt: new Date(),
		})
		.where(eq(talentFollows.id, follow.id))
		.returning();
	return updated;
}

export function parseFollowPatch(body: unknown): FollowPatch {
	if (typeof body !== 'object' || body === null) {
		return {};
	}
	const record = body as Record<string, unknown>;
	const patch: FollowPatch = {};
	const movies = asBoolean(record.followMovies);
	if (movies !== null) patch.followMovies = movies;
	const series = asBoolean(record.followSeries);
	if (series !== null) patch.followSeries = series;
	const automation = asBoolean(record.automationEnabled);
	if (automation !== null) patch.automationEnabled = automation;
	if ('automationRoleTypes' in record) {
		const raw = asStringArray(record.automationRoleTypes);
		if (!raw) {
			throw new FollowValidationError('Invalid automation roles');
		}
		const unique = [...new Set(raw)];
		if (!unique.every(isTalentRoleType)) {
			throw new FollowValidationError('Unknown automation role');
		}
		patch.automationRoleTypes = unique;
	}

	if ('selectedMovieQualityProfileId' in record) {
		patch.selectedMovieQualityProfileId =
			record.selectedMovieQualityProfileId === null || record.selectedMovieQualityProfileId === ''
				? null
				: String(record.selectedMovieQualityProfileId);
	}
	if ('selectedSeriesQualityProfileId' in record) {
		patch.selectedSeriesQualityProfileId =
			record.selectedSeriesQualityProfileId === null || record.selectedSeriesQualityProfileId === ''
				? null
				: String(record.selectedSeriesQualityProfileId);
	}
	if ('selectedMovieTagIds' in record) {
		patch.selectedMovieTagIds =
			record.selectedMovieTagIds === null ? null : (asStringArray(record.selectedMovieTagIds) ?? []);
	}
	if ('selectedSeriesTagIds' in record) {
		patch.selectedSeriesTagIds =
			record.selectedSeriesTagIds === null ? null : (asStringArray(record.selectedSeriesTagIds) ?? []);
	}
	return patch;
}

export async function requestTalentRefresh(talentId: string) {
	if (!isUuid(talentId)) {
		throw new FollowValidationError('Invalid talent id');
	}
	if (!await tmdb.isConfigured()) {
		throw new FollowValidationError('TMDb is not configured');
	}
	const [talent] = await getDb().select().from(talents).where(eq(talents.id, talentId)).limit(1);
	if (!talent) {
		return null;
	}
	await enqueueJob({ jobType: 'sync_talent', entityType: 'talent', entityId: talent.id });
	const [updated] = await getDb().select().from(talents).where(eq(talents.id, talent.id)).limit(1);
	return {
		id: talent.id,
		pending: !updated?.lastSyncedAt,
	};
}
