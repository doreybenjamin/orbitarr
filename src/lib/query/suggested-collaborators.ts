import { sql } from 'drizzle-orm';
import { MASS_GUEST_APPEARANCE_FOLLOWED_TALENT_LIMIT } from '../format';
import { runDbOperation } from '../db/client';
import { mediaCredits, talentFollows, talents } from '../db/schema';
import { HOME_SUGGESTED_TALENT_FETCH } from './home-limits';

export type SuggestedTalentCollaborator = {
	talent: {
		id: string;
		tmdbId: number;
		name: string;
		profilePath: string | null;
		knownForDepartment: string | null;
		placeOfBirth: string | null;
	};
	collabCount: number;
	followedTalentCount: number;
};

const CACHE_TTL_MS = 15 * 60 * 1000;

let cache:
	| {
			expiresAt: number;
			limit: number;
			data: SuggestedTalentCollaborator[];
	  }
	| null = null;

export function invalidateSuggestedCollaboratorsCache(): void {
	cache = null;
}

function readCache(limit: number): SuggestedTalentCollaborator[] | null {
	if (!cache || cache.limit !== limit || Date.now() >= cache.expiresAt) {
		return null;
	}
	return cache.data;
}

function writeCache(limit: number, data: SuggestedTalentCollaborator[]): void {
	cache = { expiresAt: Date.now() + CACHE_TTL_MS, limit, data };
}

/** Talk shows / galas where too many followed talents share one title. */
export function massGuestAppearanceMediaIdsSql() {
	return sql`(
		SELECT mc.media_id
		FROM ${mediaCredits} mc
		INNER JOIN ${talentFollows} tf ON tf.talent_id = mc.talent_id
		GROUP BY mc.media_id
		HAVING COUNT(DISTINCT tf.talent_id) > ${MASS_GUEST_APPEARANCE_FOLLOWED_TALENT_LIMIT}
	)`;
}

function rowsFromDbExecute<T extends Record<string, unknown>>(result: unknown): T[] {
	if (Array.isArray(result)) {
		return result as T[];
	}
	if (result && typeof result === 'object' && 'rows' in result && Array.isArray(result.rows)) {
		return result.rows as T[];
	}
	return [];
}

/** Talents not followed who share the most titles with followed talents (local credits). */
export async function listSuggestedTalentCollaborators(
	limit = HOME_SUGGESTED_TALENT_FETCH,
): Promise<SuggestedTalentCollaborator[]> {
	const cached = readCache(limit);
	if (cached) {
		return cached;
	}

	const rows = await runDbOperation(
		'talent.suggestedCollaborators',
		async (db) => {
			const result = await db.execute<{
				talent_id: string;
				tmdb_id: number;
				name: string;
				profile_path: string | null;
				known_for_department: string | null;
				place_of_birth: string | null;
				collab_count: number;
				followed_talent_count: number;
			}>(sql`
				WITH followed AS (
					SELECT talent_id FROM ${talentFollows}
				),
				eligible_media AS (
					SELECT DISTINCT mc.media_id, mc.talent_id AS followed_id
					FROM ${mediaCredits} mc
					INNER JOIN followed f ON f.talent_id = mc.talent_id
					WHERE mc.media_id NOT IN ${massGuestAppearanceMediaIdsSql()}
				),
				co_talents AS (
					SELECT mc.talent_id AS candidate_id, em.media_id, em.followed_id
					FROM eligible_media em
					INNER JOIN ${mediaCredits} mc ON mc.media_id = em.media_id
					LEFT JOIN followed f ON f.talent_id = mc.talent_id
					WHERE f.talent_id IS NULL
				),
				ranked AS (
					SELECT
						candidate_id,
						COUNT(DISTINCT media_id)::int AS collab_count,
						COUNT(DISTINCT followed_id)::int AS followed_talent_count
					FROM co_talents
					GROUP BY candidate_id
					HAVING COUNT(DISTINCT media_id) >= 2
					ORDER BY collab_count DESC, followed_talent_count DESC
					LIMIT ${limit}
				)
				SELECT
					t.id AS talent_id,
					t.tmdb_id,
					t.name,
					t.profile_path,
					t.known_for_department,
					t.place_of_birth,
					r.collab_count,
					r.followed_talent_count
				FROM ranked r
				INNER JOIN ${talents} t ON t.id = r.candidate_id
				ORDER BY r.collab_count DESC, r.followed_talent_count DESC, t.name ASC
			`);

			return rowsFromDbExecute<{
				talent_id: string;
				tmdb_id: number;
				name: string;
				profile_path: string | null;
				known_for_department: string | null;
				place_of_birth: string | null;
				collab_count: number | string;
				followed_talent_count: number | string;
			}>(result).map((row) => ({
				talent: {
					id: row.talent_id,
					tmdbId: row.tmdb_id,
					name: row.name,
					profilePath: row.profile_path,
					knownForDepartment: row.known_for_department,
					placeOfBirth: row.place_of_birth,
				},
				collabCount: Number(row.collab_count),
				followedTalentCount: Number(row.followed_talent_count),
			}));
		},
		{ limit },
	);

	writeCache(limit, rows);
	return rows;
}
