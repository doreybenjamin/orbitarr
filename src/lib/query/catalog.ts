import { and, count, desc, eq, ilike, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import type { ArrFilter, CatalogSort } from '../catalog/filters';
import { TALENT_FILMOGRAPHY_DEFAULT_SORT } from '../catalog/filters';
import { getDb, runDbOperation } from '../db/client';
import {
	activityEvents,
	arrInstances,
	arrMedia,
	arrQualityProfiles,
	hiddenMedia,
	media,
	mediaCredits,
	syncJobs,
	talentFollows,
	talentRoles,
	talents,
	tmdbLists,
} from '../db/schema';
import { offsetForPage, PAGE_SIZE } from './pagination';
import { syncLocalArrMediaFromRemote } from '../arr/mutate';
import { ensureMediaDetails, hydrateMissingOriginCountries, hydrateMissingVoteAverages, isTmdbNotFound, markMediaUnavailable } from '../media/hydrate';
import { ensureTitleCreditsIfMissing } from '../media/title-credits';
import { logger } from '../server/logger';
import { tmdb } from '../tmdb/client';
import { HOME_UPCOMING_FETCH, UPCOMING_CATALOG_FETCH_CAP } from './home-limits';
import {
	listSuggestedTalentCollaborators,
	massGuestAppearanceMediaIdsSql,
	type SuggestedTalentCollaborator,
} from './suggested-collaborators';
import { isUpcomingTitle, collapseSharedPosterRows, mergeFollowedTalentCountsAfterCollapse, isMassGuestAppearanceTitle, excludeMassGuestAppearanceTitles, normalizeGenreList } from '../format';
import { creditMatchesAutomation, mergeTalentCreditFields, type TalentRoleType } from '../talent/roles';
import {
	ensureTrendingFresh,
	parseTmdbIdList,
	TRENDING_MOVIE_KEY,
	TRENDING_SERIES_KEY,
} from '../tmdb/trending';

export type MediaRow = typeof media.$inferSelect;

export type CatalogPoster = {
	media: MediaRow;
	hasFile: boolean | null;
	arrStatus: string | null;
	profileName?: string | null;
	qualityName?: string | null;
	talentName?: string | null;
	talentTmdbId?: number | null;
	talentProfilePath?: string | null;
	character?: string | null;
	job?: string | null;
	hidden?: boolean;
	/** Number of followed talents linked to this title (upcoming lists). */
	followedTalentCount?: number;
};

/** Lean settings panel payload — avoid stacked COUNT timeouts on the critical path. */
export async function dashboardStats() {
	try {
		return await runDbOperation('dashboard.stats', async (db) => {
			const jobs = await db.select().from(syncJobs).orderBy(desc(syncJobs.createdAt)).limit(12);
			const [nextTalent] = await db
				.select({ value: sql<Date | null>`min(${talents.nextSyncAt})` })
				.from(talents)
				.innerJoin(talentFollows, eq(talentFollows.talentId, talents.id));
			const lastSucceeded = jobs.find((job) => job.status === 'succeeded');
			return {
				follows: 0,
				titles: 0,
				inArr: 0,
				jobs,
				activity: [] as (typeof activityEvents.$inferSelect)[],
				lastSucceededAt: lastSucceeded?.completedAt ?? null,
				nextTalentSyncAt: nextTalent?.value ?? null,
			};
		});
	} catch (error) {
		logger.warn({ errorName: error instanceof Error ? error.name : typeof error }, 'dashboardStats failed');
		return {
			follows: 0,
			titles: 0,
			inArr: 0,
			jobs: [],
			activity: [],
			lastSucceededAt: null,
			nextTalentSyncAt: null,
		};
	}
}

function upcomingSql(today: string) {
	return sql`(
		coalesce(${media.releaseDate}, ${media.firstAirDate}) > ${today}
		or (
			coalesce(${media.releaseDate}, ${media.firstAirDate}) is null
			and lower(coalesce(${media.status}, '')) in ('rumored', 'planned', 'in production', 'post production', 'upcoming')
		)
	)`;
}

function followedTitleSql() {
	return sql`(
		(${media.type} = 'movie' and ${talentFollows.followMovies} = true)
		or (${media.type} = 'series' and ${talentFollows.followSeries} = true)
	)`;
}

/** Exclude talk shows / award galas with too many followed talents on one title. */
function massGuestAppearanceSql() {
	return sql`${media.id} NOT IN ${massGuestAppearanceMediaIdsSql()}`;
}

export async function homeCounts() {
	return runDbOperation('home.counts', async (db) => {
		const [follows] = await db.select({ value: count() }).from(talentFollows);
		const [present] = await db.select({ value: count() }).from(arrMedia).where(eq(arrMedia.hasFile, true));
		const [prepared] = await db
			.select({ value: count() })
			.from(arrMedia)
			.where(eq(arrMedia.hasFile, false));
		return {
			following: follows?.value ?? 0,
			present: present?.value ?? 0,
			prepared: prepared?.value ?? 0,
			missing: 0,
			upcoming: 0,
		};
	});
}

function filterActiveFailures<
	TRow extends { jobType: string; completedAt: Date | null },
>(failedRows: TRow[], lastSuccessByType: Map<string, Date>): TRow[] {
	return failedRows
		.filter((row) => {
			if (!row.completedAt) {
				return true;
			}
			const lastSucceededAt = lastSuccessByType.get(row.jobType);
			return !lastSucceededAt || row.completedAt > lastSucceededAt;
		})
		.slice(0, 5);
}

export async function syncHealth() {
	return runDbOperation('sync.health', async (db) => {
		const failedRows = await db
			.select({
				id: syncJobs.id,
				jobType: syncJobs.jobType,
				error: syncJobs.error,
				completedAt: syncJobs.completedAt,
			})
			.from(syncJobs)
			.where(eq(syncJobs.status, 'failed'))
			.orderBy(desc(syncJobs.completedAt))
			.limit(8);
		const succeededRows = await db
			.select({ jobType: syncJobs.jobType, completedAt: syncJobs.completedAt })
			.from(syncJobs)
			.where(eq(syncJobs.status, 'succeeded'))
			.orderBy(desc(syncJobs.completedAt))
			.limit(12);
		const instances = await db
			.select({
				type: arrInstances.type,
				name: arrInstances.name,
				lastTestOk: arrInstances.lastTestOk,
				lastTestError: arrInstances.lastTestError,
				lastTestedAt: arrInstances.lastTestedAt,
			})
			.from(arrInstances);
		const lastSuccessByType = new Map<string, Date>();
		for (const row of succeededRows) {
			if (row.completedAt && !lastSuccessByType.has(row.jobType)) {
				lastSuccessByType.set(row.jobType, row.completedAt);
			}
		}
		const failed = filterActiveFailures(failedRows, lastSuccessByType);
		const lastSucceededAt =
			succeededRows.reduce<Date | null>((latest, row) => {
				if (!row.completedAt) {
					return latest;
				}
				return !latest || row.completedAt > latest ? row.completedAt : latest;
			}, null) ?? null;
		return {
			failed,
			lastSucceededAt,
			instances,
		};
	});
}

const EMPTY_HOME_COUNTS = {
	following: 0,
	present: 0,
	prepared: 0,
	missing: 0,
	upcoming: 0,
};

const EMPTY_SYNC_HEALTH = {
	failed: [] as Awaited<ReturnType<typeof syncHealth>>['failed'],
	lastSucceededAt: null as Date | null,
	instances: [] as Awaited<ReturnType<typeof syncHealth>>['instances'],
};

export async function homeFeed() {
	const started = Date.now();
	let followed: Awaited<ReturnType<typeof listFollowedTalent>> = [];
	try {
		followed = await listFollowedTalent();
	} catch (error) {
		logger.warn({ err: error }, 'home followed skipped');
	}

	let upcoming: CatalogPoster[] = [];
	try {
		upcoming = await listUpcomingFromFollows(HOME_UPCOMING_FETCH, {
			hydrateCountries: false,
			hydrateVotes: false,
		});
	} catch (error) {
		logger.warn({ err: error }, 'home upcoming skipped');
	}

	let suggestedCollaborators: SuggestedTalentCollaborator[] = [];
	if (followed.length > 0) {
		try {
			suggestedCollaborators = await listSuggestedTalentCollaborators();
		} catch (error) {
			logger.warn({ err: error }, 'home suggested collaborators skipped');
		}
	}

	let trendingMovies: CatalogPoster[] = [];
	let trendingSeries: CatalogPoster[] = [];
	try {
		// Trending refresh runs on /trending/* — home reads the cached list only.
		const movies = await listTrendingCatalog('movie', { hydrateVotes: false });
		const series = await listTrendingCatalog('series', { hydrateVotes: false });
		trendingMovies = await enrichFollowedTalentBadges(movies);
		trendingSeries = await enrichFollowedTalentBadges(series);
	} catch (error) {
		logger.warn({ err: error }, 'home trending skipped');
	}

	const counts = {
		...EMPTY_HOME_COUNTS,
		following: followed.length,
		upcoming: upcoming.length,
	};

	logger.info(
		{
			event: 'home_feed',
			durationMs: Date.now() - started,
			followed: followed.length,
			upcoming: upcoming.length,
			suggestedCollaborators: suggestedCollaborators.length,
			trendingMovies: trendingMovies.length,
			trendingSeries: trendingSeries.length,
		},
		'home feed loaded',
	);
	return {
		followed,
		upcoming,
		suggestedCollaborators,
		counts,
		health: EMPTY_SYNC_HEALTH,
		trendingMovies,
		trendingSeries,
	};
}

export async function loadTrendingCatalog(
	type: 'movie' | 'series',
	options: { hydrateVotes?: boolean } = {},
): Promise<CatalogPoster[]> {
	await ensureTrendingFresh();
	const rows = await listTrendingCatalog(type, options);
	const withCountries = await hydrateMissingOriginCountries(rows);
	return enrichFollowedTalentBadges(withCountries);
}

export async function listTrendingCatalog(
	type: 'movie' | 'series',
	options: { hydrateVotes?: boolean } = {},
): Promise<CatalogPoster[]> {
	const { hydrateVotes = true } = options;
	const listKey = type === 'movie' ? TRENDING_MOVIE_KEY : TRENDING_SERIES_KEY;
	const ordered = await runDbOperation(
		'catalog.trending',
		async (db) => {
			const [cached] = await db.select().from(tmdbLists).where(eq(tmdbLists.listKey, listKey)).limit(1);
			const ids = parseTmdbIdList(cached?.tmdbIds);
			if (ids.length === 0) return [] as CatalogPoster[];
			const rows = await db
				.select({
					media,
					hasFile: arrMedia.hasFile,
					arrStatus: arrMedia.status,
					profileName: arrQualityProfiles.name,
					qualityName: arrMedia.qualityName,
				})
				.from(media)
				.leftJoin(arrMedia, eq(arrMedia.mediaId, media.id))
				.leftJoin(arrQualityProfiles, eq(arrQualityProfiles.id, arrMedia.qualityProfileId))
				.where(and(eq(media.type, type), inArray(media.tmdbId, ids)));
			const byTmdb = new Map(rows.map((row) => [row.media.tmdbId, row]));
			const result: CatalogPoster[] = [];
			for (const tmdbId of ids) {
				const row = byTmdb.get(tmdbId);
				if (!row) continue;
				result.push({
					media: row.media,
					hasFile: row.hasFile ?? null,
					arrStatus: row.arrStatus ?? null,
					profileName: row.profileName,
					qualityName: row.qualityName,
				});
			}
			return result;
		},
		{ type },
	);
	if (!hydrateVotes) {
		return ordered;
	}
	return hydrateMissingVoteAverages(ordered);
}

export async function listFollowedTalent() {
	return runDbOperation('talent.followed', async (db) => {
		const rows = await db
			.select({
				talent: {
					id: talents.id,
					tmdbId: talents.tmdbId,
					name: talents.name,
					profilePath: talents.profilePath,
					knownForDepartment: talents.knownForDepartment,
					placeOfBirth: talents.placeOfBirth,
				},
				follow: {
					automationEnabled: talentFollows.automationEnabled,
					createdAt: talentFollows.createdAt,
				},
			})
			.from(talentFollows)
			.innerJoin(talents, eq(talents.id, talentFollows.talentId));
		return rows;
	});
}

export type { SuggestedTalentCollaborator } from './suggested-collaborators';
export { listSuggestedTalentCollaborators } from './suggested-collaborators';

export async function followQuickAddByTmdbId() {
	return runDbOperation('talent.followQuickAddPrefs', async (db) => {
		const rows = await db
			.select({
				tmdbId: talents.tmdbId,
				follow: talentFollows,
			})
			.from(talentFollows)
			.innerJoin(talents, eq(talents.id, talentFollows.talentId));
		return new Map(rows.map((row) => [row.tmdbId, row.follow]));
	});
}

/** TMDb IDs of followed talents intersecting the provided list (title credits, search, etc.). */
export async function followedTalentTmdbIds(tmdbIds: number[]): Promise<Set<number>> {
	const unique = [...new Set(tmdbIds.filter((id) => Number.isInteger(id) && id > 0))];
	if (unique.length === 0) {
		return new Set();
	}
	return runDbOperation('talent.followedTmdbIds', async (db) => {
		const rows = await db
			.select({ tmdbId: talents.tmdbId })
			.from(talentFollows)
			.innerJoin(talents, eq(talents.id, talentFollows.talentId))
			.where(inArray(talents.tmdbId, unique));
		return new Set(rows.map((row) => row.tmdbId));
	}, { count: unique.length });
}

export async function getTalentByTmdbId(tmdbId: number) {
	return runDbOperation(
		'talent.byTmdbId',
		async (db) => {
			const [talent] = await db.select().from(talents).where(eq(talents.tmdbId, tmdbId)).limit(1);
			return talent ?? null;
		},
		{ tmdbId },
	);
}

export async function getFollowForTalent(talentId: string) {
	return runDbOperation(
		'talent.follow',
		async (db) => {
			const [follow] = await db
				.select()
				.from(talentFollows)
				.where(eq(talentFollows.talentId, talentId))
				.limit(1);
			return follow ?? null;
		},
		{ talentId },
	);
}

export async function listTalentRoles(talentId: string) {
	return runDbOperation(
		'talent.roles',
		(db) => db.select().from(talentRoles).where(eq(talentRoles.talentId, talentId)),
		{ talentId },
	);
}

export async function loadTalentPageOverview(tmdbId: number) {
	return runDbOperation(
		'talent.pageOverview',
		async (db) => {
			const rows = await db
				.select({
					talent: talents,
					follow: talentFollows,
					role: talentRoles,
				})
				.from(talents)
				.leftJoin(talentFollows, eq(talentFollows.talentId, talents.id))
				.leftJoin(talentRoles, eq(talentRoles.talentId, talents.id))
				.where(eq(talents.tmdbId, tmdbId));
			const first = rows[0];
			if (!first) return null;
			return {
				talent: first.talent,
				follow: first.follow,
				roles: rows.flatMap((row) => (row.role ? [row.role] : [])),
			};
		},
		{ tmdbId },
	);
}

function arrFilterSql(filter: ArrFilter | undefined) {
	switch (filter) {
		case 'in-arr':
			return isNotNull(arrMedia.id);
		case 'missing':
			return isNull(arrMedia.id);
		default:
			return undefined;
	}
}

function yearFilterSql(year: number | undefined) {
	if (year == null) {
		return undefined;
	}
	return sql`substring(coalesce(${media.releaseDate}, ${media.firstAirDate}) from 1 for 4) = ${String(year)}`;
}

function genreFilterSql(genres: string[] | undefined) {
	if (!genres || genres.length === 0) {
		return undefined;
	}
	return sql`${media.genres} ?| array[${sql.join(
		genres.map((genre) => sql`${genre}`),
		sql`, `,
	)}]::text[]`;
}

function creditRoleSql(role: TalentRoleType) {
	const job = sql`lower(coalesce(${mediaCredits.job}, ''))`;
	switch (role) {
		case 'actor':
			return eq(mediaCredits.creditType, 'cast');
		case 'director':
			return sql`(${job} in ('director', 'co-director', 'co director'))`;
		case 'cinematographer':
			return sql`(${job} like '%director of photography%' or ${job} = 'cinematographer')`;
		case 'writer':
			return sql`(${job} like '%screenplay%' or ${job} like '%writer%' or ${job} = 'story')`;
		case 'producer':
			return sql`${job} like '%producer%'`;
		case 'composer':
			return sql`(${job} like '%original music%' or ${job} in ('composer', 'music'))`;
		case 'editor':
			return sql`${job} like '%editor%'`;
		case 'creator':
			return sql`(${job} = 'creator' or ${job} like '%created by%')`;
		case 'crew':
			return sql`(
				${mediaCredits.creditType} = 'crew'
				and not (
					${job} in ('director', 'co-director', 'co director', 'cinematographer', 'composer', 'music', 'story', 'creator')
					or ${job} like '%director of photography%'
					or ${job} like '%screenplay%'
					or ${job} like '%writer%'
					or ${job} like '%producer%'
					or ${job} like '%original music%'
					or ${job} like '%editor%'
					or ${job} like '%created by%'
				)
			)`;
	}
}

/** Attach followed-talent badge data for catalog poster rows (trending, upcoming cross-links, etc.). */
export async function enrichFollowedTalentBadges(
	rows: CatalogPoster[],
	options: { excludeTalentId?: string; removeMassGuestAppearances?: boolean } = {},
): Promise<CatalogPoster[]> {
	const { excludeTalentId, removeMassGuestAppearances = false } = options;
	if (rows.length === 0) {
		return rows;
	}
	return runDbOperation('talent.followedTalentBadges', async (db) => {
		const mediaIds = [...new Set(rows.map((row) => row.media.id))];
		const conditions = [inArray(mediaCredits.mediaId, mediaIds)];
		if (excludeTalentId) {
			conditions.push(ne(mediaCredits.talentId, excludeTalentId));
		}
		const links = await db
			.select({
				mediaId: mediaCredits.mediaId,
				talentTmdbId: talents.tmdbId,
				talentName: talents.name,
				talentProfilePath: talents.profilePath,
			})
			.from(mediaCredits)
			.innerJoin(talentFollows, eq(talentFollows.talentId, mediaCredits.talentId))
			.innerJoin(talents, eq(talents.id, mediaCredits.talentId))
			.where(and(...conditions))
			.orderBy(talents.name);

		const byMedia = new Map<string, typeof links>();
		for (const link of links) {
			const bucket = byMedia.get(link.mediaId) ?? [];
			bucket.push(link);
			byMedia.set(link.mediaId, bucket);
		}

		return rows
			.map((row) => {
				const talentsForMedia = byMedia.get(row.media.id) ?? [];
				if (talentsForMedia.length === 0 || isMassGuestAppearanceTitle(talentsForMedia.length)) {
					return row;
				}
				const first = talentsForMedia[0];
				return {
					...row,
					talentTmdbId: first.talentTmdbId,
					talentName: first.talentName,
					talentProfilePath: first.talentProfilePath,
					followedTalentCount: talentsForMedia.length,
				};
			})
			.filter((row) => !removeMassGuestAppearances || !isMassGuestAppearanceTitle(row.followedTalentCount));
	}, { excludeTalentId: excludeTalentId ?? null, mediaCount: rows.length, removeMassGuestAppearances });
}

/** Attach followed-talent badge data for titles linked to other followed talents. */
export async function enrichOtherFollowedTalents(
	rows: CatalogPoster[],
	excludeTalentId: string,
): Promise<CatalogPoster[]> {
	return enrichFollowedTalentBadges(rows, { excludeTalentId, removeMassGuestAppearances: true });
}

function filmographyOrderSql(sort: CatalogSort) {
	const release = sql`coalesce(${media.releaseDate}, ${media.firstAirDate})`;
	switch (sort) {
		case 'release-desc':
			return sql`${release} desc nulls last, ${media.title} asc`;
		case 'title-asc':
			return sql`${media.title} asc`;
		case 'title-desc':
			return sql`${media.title} desc`;
		case 'followed-talents-desc':
			return sql`(
				select count(distinct tf.talent_id)
				from media_credits mc
				inner join talent_follows tf on tf.talent_id = mc.talent_id
				where mc.media_id = ${media.id}
			) desc, ${release} asc nulls last, ${media.title} asc`;
		default:
			return sql`${release} asc nulls last, ${media.title} asc`;
	}
}

export async function listTalentFilmographyGenres(talentId: string): Promise<string[]> {
	return runDbOperation('talent.filmographyGenres', async (db) => {
		const rows = await db
			.select({ genres: media.genres })
			.from(media)
			.innerJoin(mediaCredits, eq(mediaCredits.mediaId, media.id))
			.where(eq(mediaCredits.talentId, talentId));
		const seen = new Set<string>();
		const labels: string[] = [];
		for (const row of rows) {
			for (const genre of normalizeGenreList(row.genres)) {
				const key = genre.toLowerCase();
				if (seen.has(key)) {
					continue;
				}
				seen.add(key);
				labels.push(genre);
			}
		}
		return labels.sort((a, b) => a.localeCompare(b, 'en'));
	}, { talentId });
}

export async function listTalentFilmographyYears(talentId: string, limit = 8): Promise<number[]> {
	return runDbOperation('talent.filmographyYears', async (db) => {
		const rows = await db
			.select({
				year: sql<string | null>`substring(coalesce(${media.releaseDate}, ${media.firstAirDate}) from 1 for 4)`,
			})
			.from(media)
			.innerJoin(mediaCredits, eq(mediaCredits.mediaId, media.id))
			.where(eq(mediaCredits.talentId, talentId))
			.groupBy(sql`substring(coalesce(${media.releaseDate}, ${media.firstAirDate}) from 1 for 4)`)
			.orderBy(sql`substring(coalesce(${media.releaseDate}, ${media.firstAirDate}) from 1 for 4) desc nulls last`)
			.limit(Math.max(limit, 1) + 4);

		const years: number[] = [];
		for (const row of rows) {
			const year = Number.parseInt(row.year ?? '', 10);
			if (!Number.isInteger(year) || year < 1888) {
				continue;
			}
			if (!years.includes(year)) {
				years.push(year);
			}
			if (years.length >= limit) {
				break;
			}
		}
		return years;
	}, { talentId, limit });
}

export async function listTalentFilmography(
	talentId: string,
	page: number,
	type?: 'movie' | 'series',
	role?: TalentRoleType,
	arr?: ArrFilter,
	year?: number | null,
	sort: CatalogSort = TALENT_FILMOGRAPHY_DEFAULT_SORT,
	genres?: string[],
) {
	return runDbOperation('talent.filmography', async (db) => {
		const filters = [eq(mediaCredits.talentId, talentId)];
		if (type) {
			filters.push(eq(media.type, type));
		}
		if (role) {
			filters.push(creditRoleSql(role));
		}
		const arrSql = arrFilterSql(arr);
		if (arrSql) {
			filters.push(arrSql);
		}
		const yearSql = yearFilterSql(year ?? undefined);
		if (yearSql) {
			filters.push(yearSql);
		}
		const genreSql = genreFilterSql(genres);
		if (genreSql) {
			filters.push(genreSql);
		}
		filters.push(massGuestAppearanceSql());
		const where = and(...filters);

		const pageIds = await db
		.select({
			id: media.id,
			total: sql<number>`cast(count(*) over() as int)`,
		})
		.from(media)
		.innerJoin(mediaCredits, eq(mediaCredits.mediaId, media.id))
		.leftJoin(arrMedia, eq(arrMedia.mediaId, media.id))
		.where(where)
		.groupBy(media.id, media.releaseDate, media.firstAirDate, media.title)
		.orderBy(filmographyOrderSql(sort))
		.limit(PAGE_SIZE)
		.offset(offsetForPage(page));

		const ids = pageIds.map((row) => row.id);
		if (ids.length === 0) {
			return { total: 0, rows: [] as CatalogPoster[] };
		}

		const raw = await db
		.select({
			media,
			creditType: mediaCredits.creditType,
			department: mediaCredits.department,
			job: mediaCredits.job,
			character: mediaCredits.character,
			hasFile: arrMedia.hasFile,
			arrStatus: arrMedia.status,
			hiddenAt: hiddenMedia.createdAt,
		})
		.from(media)
		.innerJoin(
			mediaCredits,
			and(
				eq(mediaCredits.mediaId, media.id),
				eq(mediaCredits.talentId, talentId),
				...(role ? [creditRoleSql(role)] : []),
			),
		)
		.leftJoin(arrMedia, eq(arrMedia.mediaId, media.id))
		.leftJoin(hiddenMedia, eq(hiddenMedia.mediaId, media.id))
		.where(inArray(media.id, ids));

		const byId = new Map<
			string,
			{
				media: typeof media.$inferSelect;
				hasFile: boolean | null;
				arrStatus: string | null;
				hiddenAt: Date | null;
				credits: Array<{
					creditType: 'cast' | 'crew';
					department: string | null;
					job: string | null;
					character: string | null;
				}>;
			}
		>();
		for (const row of raw) {
			const bucket = byId.get(row.media.id) ?? {
				media: row.media,
				hasFile: row.hasFile,
				arrStatus: row.arrStatus,
				hiddenAt: row.hiddenAt,
				credits: [],
			};
			bucket.credits.push({
				creditType: row.creditType,
				department: row.department,
				job: row.job,
				character: row.character,
			});
			byId.set(row.media.id, bucket);
		}
		const rows = ids.flatMap((id) => {
			const bucket = byId.get(id);
			if (!bucket) {
				return [];
			}
			const { character, job } = mergeTalentCreditFields(bucket.credits);
			return [
				{
					media: bucket.media,
					hasFile: bucket.hasFile,
					arrStatus: bucket.arrStatus,
					character,
					job,
					hidden: Boolean(bucket.hiddenAt),
				},
			];
		});

		return { total: pageIds[0]?.total ?? 0, rows: await hydrateMissingVoteAverages(collapseSharedPosterRows(rows)) };
	}, { talentId, page, mediaType: type ?? null, role: role ?? null, arr: arr ?? null, year: year ?? null, sort });
}

export async function listMissingFromFollows(limit: number): Promise<CatalogPoster[]> {
	const db = getDb();
	const rows = await db
		.select({
			media,
			talentName: talents.name,
			creditType: mediaCredits.creditType,
			department: mediaCredits.department,
			job: mediaCredits.job,
			automationRoleTypes: talentFollows.automationRoleTypes,
		})
		.from(media)
		.innerJoin(mediaCredits, eq(mediaCredits.mediaId, media.id))
		.innerJoin(talentFollows, eq(talentFollows.talentId, mediaCredits.talentId))
		.innerJoin(talents, eq(talents.id, talentFollows.talentId))
		.leftJoin(arrMedia, eq(arrMedia.mediaId, media.id))
		.leftJoin(hiddenMedia, eq(hiddenMedia.mediaId, media.id))
		.where(and(isNull(arrMedia.id), isNull(hiddenMedia.mediaId)))
		.orderBy(sql`coalesce(${media.releaseDate}, ${media.firstAirDate}) desc nulls last`, media.title)
		.limit(Math.max(limit * 20, 200));

	const unique = new Map<string, CatalogPoster>();
	for (const row of rows) {
		if (unique.has(row.media.id)) {
			continue;
		}
		if (!creditMatchesAutomation(row.automationRoleTypes, row)) {
			continue;
		}
		if (isUpcomingTitle(row.media)) {
			continue;
		}
		unique.set(row.media.id, {
			media: row.media,
			hasFile: null,
			arrStatus: null,
			talentName: row.talentName,
		});
		if (unique.size >= limit) {
			break;
		}
	}
	return collapseSharedPosterRows([...unique.values()]);
}

export async function listUpcomingFromFollows(
	limit = 0,
	options: { hydrateCountries?: boolean; hydrateVotes?: boolean } = {},
): Promise<CatalogPoster[]> {
	const { hydrateCountries = true, hydrateVotes = true } = options;
	return runDbOperation('catalog.upcomingFollows', async (db) => {
		const today = new Date().toISOString().slice(0, 10);
		const unlimited = limit <= 0;
		const query = db
			.select({
				media,
				talentName: talents.name,
				talentTmdbId: talents.tmdbId,
				talentProfilePath: talents.profilePath,
				hasFile: arrMedia.hasFile,
				arrStatus: arrMedia.status,
			})
			.from(media)
			.innerJoin(mediaCredits, eq(mediaCredits.mediaId, media.id))
			.innerJoin(talentFollows, eq(talentFollows.talentId, mediaCredits.talentId))
			.innerJoin(talents, eq(talents.id, talentFollows.talentId))
			.leftJoin(arrMedia, eq(arrMedia.mediaId, media.id))
			.leftJoin(hiddenMedia, eq(hiddenMedia.mediaId, media.id))
			.where(and(isNull(hiddenMedia.mediaId), upcomingSql(today), followedTitleSql(), massGuestAppearanceSql()))
			.orderBy(sql`coalesce(${media.releaseDate}, ${media.firstAirDate}) asc nulls last`, media.title);

		const rows = unlimited
			? await query.limit(UPCOMING_CATALOG_FETCH_CAP)
			: await query.limit(Math.max(limit + 12, limit));

		const talentIdsByMedia = new Map<string, Set<number>>();
		for (const row of rows) {
			if (row.talentTmdbId != null) {
				const linked = talentIdsByMedia.get(row.media.id) ?? new Set<number>();
				linked.add(row.talentTmdbId);
				talentIdsByMedia.set(row.media.id, linked);
			}
		}

		const unique = new Map<string, CatalogPoster>();
		for (const row of rows) {
			if (unique.has(row.media.id)) {
				continue;
			}
			unique.set(row.media.id, {
				media: row.media,
				hasFile: row.hasFile,
				arrStatus: row.arrStatus,
				talentName: row.talentName,
				talentTmdbId: row.talentTmdbId,
				talentProfilePath: row.talentProfilePath,
				followedTalentCount: talentIdsByMedia.get(row.media.id)?.size ?? 1,
			});
			if (!unlimited && unique.size >= limit) {
				break;
			}
		}
		const allRows = [...unique.values()];
		const collapsed = collapseSharedPosterRows(allRows);
		const merged = excludeMassGuestAppearanceTitles(mergeFollowedTalentCountsAfterCollapse(allRows, collapsed));
		const hydratedCountries = hydrateCountries ? await hydrateMissingOriginCountries(merged) : merged;
		return hydrateVotes ? await hydrateMissingVoteAverages(hydratedCountries) : hydratedCountries;
	}, { limit: limit > 0 ? limit : null, unlimited: limit <= 0, hydrateCountries, hydrateVotes });
}

export async function listUpcomingForTalent(
	talentId: string,
	limit = 24,
	followSnapshot?: typeof talentFollows.$inferSelect | null,
): Promise<CatalogPoster[]> {
	return runDbOperation('talent.upcoming', async (db) => {
		const today = new Date().toISOString().slice(0, 10);
		const follow =
			followSnapshot === undefined
				? (
						await db
							.select()
							.from(talentFollows)
							.where(eq(talentFollows.talentId, talentId))
							.limit(1)
					)[0]
				: followSnapshot;
		const rows = await db
			.select({
				media,
				creditType: mediaCredits.creditType,
				department: mediaCredits.department,
				hasFile: arrMedia.hasFile,
				arrStatus: arrMedia.status,
				character: mediaCredits.character,
				job: mediaCredits.job,
				hiddenAt: hiddenMedia.createdAt,
			})
			.from(media)
			.innerJoin(mediaCredits, eq(mediaCredits.mediaId, media.id))
			.leftJoin(arrMedia, eq(arrMedia.mediaId, media.id))
			.leftJoin(hiddenMedia, eq(hiddenMedia.mediaId, media.id))
			.where(and(eq(mediaCredits.talentId, talentId), isNull(hiddenMedia.mediaId), upcomingSql(today), massGuestAppearanceSql()))
			.orderBy(sql`coalesce(${media.releaseDate}, ${media.firstAirDate}) asc nulls last`, media.title)
			.limit(Math.max(limit * 2, limit + 8));

		const buckets = new Map<
			string,
			{
				media: typeof media.$inferSelect;
				hasFile: boolean | null;
				arrStatus: string | null;
				hiddenAt: Date | null;
				credits: Array<{
					creditType: 'cast' | 'crew';
					department: string | null;
					job: string | null;
					character: string | null;
				}>;
			}
		>();
		const orderIds: string[] = [];
		for (const row of rows) {
			if (!buckets.has(row.media.id)) {
				orderIds.push(row.media.id);
			}
			const bucket = buckets.get(row.media.id) ?? {
				media: row.media,
				hasFile: row.hasFile,
				arrStatus: row.arrStatus,
				hiddenAt: row.hiddenAt,
				credits: [],
			};
			bucket.credits.push({
				creditType: row.creditType,
				department: row.department,
				job: row.job,
				character: row.character,
			});
			buckets.set(row.media.id, bucket);
		}

		const unique = new Map<string, CatalogPoster>();
		for (const mediaId of orderIds) {
			const bucket = buckets.get(mediaId);
			if (!bucket) {
				continue;
			}
			if (follow) {
				if (bucket.media.type === 'movie' && !follow.followMovies) continue;
				if (bucket.media.type === 'series' && !follow.followSeries) continue;
			}
			const { character, job } = mergeTalentCreditFields(bucket.credits);
			unique.set(mediaId, {
				media: bucket.media,
				hasFile: bucket.hasFile,
				arrStatus: bucket.arrStatus,
				character,
				job,
				hidden: Boolean(bucket.hiddenAt),
			});
			if (unique.size >= limit) {
				break;
			}
		}
		return hydrateMissingVoteAverages(collapseSharedPosterRows([...unique.values()]));
	}, { talentId, limit });
}


export async function listRecentInArr(limit: number): Promise<CatalogPoster[]> {
	const db = getDb();
	const rows = await db
		.select({
			media,
			hasFile: arrMedia.hasFile,
			arrStatus: arrMedia.status,
			profileName: arrQualityProfiles.name,
			qualityName: arrMedia.qualityName,
		})
		.from(media)
		.innerJoin(arrMedia, eq(arrMedia.mediaId, media.id))
		.leftJoin(arrQualityProfiles, eq(arrQualityProfiles.id, arrMedia.qualityProfileId))
		.orderBy(desc(arrMedia.updatedAt))
		.limit(limit);

	return rows.map((row) => ({
		media: row.media,
		hasFile: row.hasFile,
		arrStatus: row.arrStatus,
		profileName: row.profileName,
		qualityName: row.qualityName,
	}));
}

export async function listCatalog(
	type: 'movie' | 'series',
	page: number,
	q: string,
	arr?: ArrFilter,
) {
	try {
		return await runDbOperation(
			'catalog.list',
			async (db) => {
				const filters = [eq(media.type, type)];
				if (q.trim().length > 0) {
					const needle = q.trim().replace(/[%_]/g, '').slice(0, 80);
					if (needle) {
						filters.push(
							or(ilike(media.title, `%${needle}%`), ilike(media.originalTitle, `%${needle}%`))!,
						);
					}
				}
				const arrSql = arrFilterSql(arr);
				if (arrSql) {
					filters.push(arrSql);
				}
				const where = and(...filters);
				const pageRows = await db
					.select({
						media,
						hasFile: arrMedia.hasFile,
						arrStatus: arrMedia.status,
						qualityName: arrMedia.qualityName,
						profileName: arrQualityProfiles.name,
						total: sql<number>`cast(count(*) over() as int)`,
					})
					.from(media)
					.leftJoin(arrMedia, eq(arrMedia.mediaId, media.id))
					.leftJoin(arrQualityProfiles, eq(arrQualityProfiles.id, arrMedia.qualityProfileId))
					.where(where)
					.orderBy(media.title)
					.limit(PAGE_SIZE)
					.offset(offsetForPage(page));
				return {
					total: pageRows[0]?.total ?? 0,
					rows: await hydrateMissingVoteAverages(
						pageRows.map(({ total: _total, ...row }) => row),
					),
				};
			},
			{ mediaType: type, page, hasSearch: q.trim().length > 0, arr: arr ?? null },
		);
	} catch (error) {
		logger.warn(
			{ errorName: error instanceof Error ? error.name : typeof error, type, page, hasSearch: q.length > 0 },
			'listCatalog failed',
		);
		return { total: 0, rows: [] };
	}
}

export async function getCatalogItem(type: 'movie' | 'series', tmdbId: number) {
	const arrType = type === 'movie' ? 'radarr' : 'sonarr';
	return runDbOperation(
		'catalog.item',
		async (db) => {
			const [itemRow] = await db
				.select({
					item: media,
					arrMediaId: arrMedia.mediaId,
					arrInstanceType: arrInstances.type,
					arr: {
						hasFile: arrMedia.hasFile,
						status: arrMedia.status,
						qualityName: arrMedia.qualityName,
						monitored: arrMedia.monitored,
						profileId: arrQualityProfiles.id,
						profileName: arrQualityProfiles.name,
						tagExternalIds: arrMedia.tags,
					},
					hiddenId: hiddenMedia.mediaId,
				})
				.from(media)
				.leftJoin(arrMedia, eq(arrMedia.mediaId, media.id))
				.leftJoin(arrInstances, eq(arrInstances.id, arrMedia.arrInstanceId))
				.leftJoin(arrQualityProfiles, eq(arrQualityProfiles.id, arrMedia.qualityProfileId))
				.leftJoin(hiddenMedia, eq(hiddenMedia.mediaId, media.id))
				.where(and(eq(media.type, type), eq(media.tmdbId, tmdbId)))
				.limit(1);
			if (!itemRow) {
				return null;
			}

			const creditRows = await db
				.select({
					talent: talents,
					creditType: mediaCredits.creditType,
					job: mediaCredits.job,
					department: mediaCredits.department,
					character: mediaCredits.character,
				})
				.from(mediaCredits)
				.innerJoin(talents, eq(talents.id, mediaCredits.talentId))
				.where(eq(mediaCredits.mediaId, itemRow.item.id))
				.orderBy(mediaCredits.creditType, mediaCredits.order, talents.name);

			const credits = creditRows.map((row) => ({
				talent: row.talent,
				creditType: row.creditType,
				job: row.job,
				department: row.department,
				character: row.character,
			}));

			return {
				item: itemRow.item,
				hidden: Boolean(itemRow.hiddenId),
				arr: itemRow.arrMediaId && itemRow.arrInstanceType === arrType ? itemRow.arr : null,
				credits,
			};
		},
		{ mediaType: type, tmdbId },
	);
}

export async function loadCatalogItemPage(type: 'movie' | 'series', tmdbId: number) {
	let data = await getCatalogItem(type, tmdbId);
	if (!data) {
		return null;
	}

	try {
		await syncLocalArrMediaFromRemote(data.item);
	} catch (error) {
		logger.warn({ tmdbId, mediaType: type, err: error }, 'arr presence sync skipped');
	}

	if (await tmdb.isConfigured()) {
		try {
			await ensureMediaDetails(data.item, { enrich: true, credits: true });
			await ensureTitleCreditsIfMissing(data.item);
			const refreshed = await getCatalogItem(type, tmdbId);
			if (refreshed) {
				data = refreshed;
			}
		} catch (error) {
			if (isTmdbNotFound(error)) {
				await markMediaUnavailable(data.item);
				const refreshed = await getCatalogItem(type, tmdbId);
				if (refreshed) {
					data = refreshed;
				}
			} else {
				logger.warn({ tmdbId, mediaType: type, err: error }, 'catalog item page hydrate skipped');
			}
		}
	} else {
		const refreshed = await getCatalogItem(type, tmdbId);
		if (refreshed) {
			data = refreshed;
		}
	}

	return data;
}

export async function listHidden(page: number) {
	return runDbOperation('catalog.hidden', async (db) => {
		const pageRows = await db
			.select({
				media,
				hasFile: arrMedia.hasFile,
				arrStatus: arrMedia.status,
				total: sql<number>`cast(count(*) over() as int)`,
			})
			.from(hiddenMedia)
			.innerJoin(media, eq(media.id, hiddenMedia.mediaId))
			.leftJoin(arrMedia, eq(arrMedia.mediaId, media.id))
			.orderBy(desc(hiddenMedia.createdAt))
			.limit(PAGE_SIZE)
			.offset(offsetForPage(page));
		return {
			total: pageRows[0]?.total ?? 0,
			rows: pageRows.map((row) => ({
				media: row.media,
				hasFile: row.hasFile,
				arrStatus: row.arrStatus,
				hidden: true,
			})),
		};
	}, { page });
}

export async function listActivity(page: number) {
	return runDbOperation('activity.list', async (db) => {
		const pageRows = await db
			.select({
				id: activityEvents.id,
				action: activityEvents.action,
				entityType: activityEvents.entityType,
				entityId: activityEvents.entityId,
				detail: activityEvents.detail,
				createdAt: activityEvents.createdAt,
				total: sql<number>`cast(count(*) over() as int)`,
			})
			.from(activityEvents)
			.orderBy(desc(activityEvents.createdAt))
			.limit(PAGE_SIZE)
			.offset(offsetForPage(page));
		return {
			total: pageRows[0]?.total ?? 0,
			rows: pageRows.map(({ total: _total, ...row }) => row),
		};
	}, { page });
}

export { PAGE_SIZE };
