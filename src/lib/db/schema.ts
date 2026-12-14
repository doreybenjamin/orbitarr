import {
	bigint,
	boolean,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	real,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from 'drizzle-orm/pg-core';

export const mediaTypeEnum = pgEnum('media_type', ['movie', 'series']);
export const arrTypeEnum = pgEnum('arr_type', ['radarr', 'sonarr']);
export const talentRoleTypeEnum = pgEnum('talent_role_type', [
	'actor',
	'director',
	'cinematographer',
	'writer',
	'producer',
	'composer',
	'editor',
	'creator',
	'crew',
]);
export const creditTypeEnum = pgEnum('credit_type', ['cast', 'crew']);
export const jobStatusEnum = pgEnum('job_status', [
	'queued',
	'running',
	'succeeded',
	'failed',
]);
export const jobTypeEnum = pgEnum('job_type', [
	'sync_talent',
	'sync_media',
	'sync_radarr',
	'sync_sonarr',
	'discover_projects',
	'calculate_recommendations',
	'apply_follow_preferences',
	'add_to_radarr',
	'add_to_sonarr',
]);

const timestamps = {
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

export const talents = pgTable(
	'talents',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		tmdbId: integer('tmdb_id').notNull(),
		name: text('name').notNull(),
		biography: text('biography'),
		profilePath: text('profile_path'),
		knownForDepartment: text('known_for_department'),
		birthday: text('birthday'),
		deathday: text('deathday'),
		placeOfBirth: text('place_of_birth'),
		lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
		nextSyncAt: timestamp('next_sync_at', { withTimezone: true }),
		...timestamps,
	},
	(table) => [
		uniqueIndex('talents_tmdb_id_idx').on(table.tmdbId),
		index('talents_next_sync_at_idx').on(table.nextSyncAt),
	],
);

export const talentRoles = pgTable(
	'talent_roles',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		talentId: uuid('talent_id')
			.notNull()
			.references(() => talents.id, { onDelete: 'cascade' }),
		roleType: talentRoleTypeEnum('role_type').notNull(),
	},
	(table) => [uniqueIndex('talent_roles_talent_role_idx').on(table.talentId, table.roleType)],
);

export const talentFollows = pgTable(
	'talent_follows',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		talentId: uuid('talent_id')
			.notNull()
			.references(() => talents.id, { onDelete: 'cascade' }),
		followMovies: boolean('follow_movies').notNull().default(true),
		followSeries: boolean('follow_series').notNull().default(true),
		automationEnabled: boolean('automation_enabled').notNull().default(false),
		automationRoleTypes: jsonb('automation_role_types').$type<string[]>().notNull().default([]),
		recommendedMovieQualityProfileId: uuid('recommended_movie_quality_profile_id'),
		recommendedSeriesQualityProfileId: uuid('recommended_series_quality_profile_id'),
		selectedMovieQualityProfileId: uuid('selected_movie_quality_profile_id'),
		selectedSeriesQualityProfileId: uuid('selected_series_quality_profile_id'),
		recommendedMovieTagIds: jsonb('recommended_movie_tag_ids').$type<string[]>().notNull().default([]),
		recommendedSeriesTagIds: jsonb('recommended_series_tag_ids').$type<string[]>().notNull().default([]),
		selectedMovieTagIds: jsonb('selected_movie_tag_ids').$type<string[] | null>(),
		selectedSeriesTagIds: jsonb('selected_series_tag_ids').$type<string[] | null>(),
		recommendationCounts: jsonb('recommendation_counts').$type<Record<string, unknown>>(),
		recommendationIsTieMovie: boolean('recommendation_is_tie_movie').notNull().default(false),
		recommendationIsTieSeries: boolean('recommendation_is_tie_series').notNull().default(false),
		...timestamps,
	},
	(table) => [uniqueIndex('talent_follows_talent_id_idx').on(table.talentId)],
);

export const media = pgTable(
	'media',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		type: mediaTypeEnum('type').notNull(),
		tmdbId: integer('tmdb_id').notNull(),
		imdbId: text('imdb_id'),
		tvdbId: integer('tvdb_id'),
		title: text('title').notNull(),
		originalTitle: text('original_title'),
		overview: text('overview'),
		posterPath: text('poster_path'),
		backdropPath: text('backdrop_path'),
		releaseDate: text('release_date'),
		firstAirDate: text('first_air_date'),
		status: text('status'),
		runtime: integer('runtime'),
		genres: jsonb('genres').$type<string[] | null>(),
		originCountries: jsonb('origin_countries').$type<string[] | null>(),
		voteAverage: real('vote_average'),
		seasonCount: integer('season_count'),
		episodeCount: integer('episode_count'),
		lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
		creditsSyncedAt: timestamp('credits_synced_at', { withTimezone: true }),
		...timestamps,
	},
	(table) => [
		uniqueIndex('media_type_tmdb_id_idx').on(table.type, table.tmdbId),
		index('media_last_synced_at_idx').on(table.lastSyncedAt),
		index('media_type_title_idx').on(table.type, table.title),
	],
);

export const hiddenMedia = pgTable('hidden_media', {
	mediaId: uuid('media_id')
		.primaryKey()
		.references(() => media.id, { onDelete: 'cascade' }),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const mediaCredits = pgTable(
	'media_credits',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		mediaId: uuid('media_id')
			.notNull()
			.references(() => media.id, { onDelete: 'cascade' }),
		talentId: uuid('talent_id')
			.notNull()
			.references(() => talents.id, { onDelete: 'cascade' }),
		creditType: creditTypeEnum('credit_type').notNull(),
		department: text('department'),
		job: text('job').notNull().default(''),
		character: text('character').notNull().default(''),
		order: integer('order'),
	},
	(table) => [
		index('media_credits_talent_id_idx').on(table.talentId),
		index('media_credits_media_id_idx').on(table.mediaId),
		index('media_credits_media_talent_idx').on(table.mediaId, table.talentId),
		uniqueIndex('media_credits_identity_idx').on(
			table.mediaId,
			table.talentId,
			table.creditType,
			table.job,
			table.character,
		),
	],
);

export const arrInstances = pgTable(
	'arr_instances',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		type: arrTypeEnum('type').notNull(),
		name: text('name').notNull(),
		baseUrl: text('base_url').notNull(),
		encryptedApiKey: text('encrypted_api_key').notNull(),
		enabled: boolean('enabled').notNull().default(true),
		defaultRootFolderPath: text('default_root_folder_path'),
		lastTestedAt: timestamp('last_tested_at', { withTimezone: true }),
		lastTestOk: boolean('last_test_ok'),
		lastTestError: text('last_test_error'),
		version: text('version'),
		lastLibrarySyncedAt: timestamp('last_library_synced_at', { withTimezone: true }),
		...timestamps,
	},
	(table) => [uniqueIndex('arr_instances_type_idx').on(table.type)],
);

export const arrQualityProfiles = pgTable(
	'arr_quality_profiles',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		arrInstanceId: uuid('arr_instance_id')
			.notNull()
			.references(() => arrInstances.id, { onDelete: 'cascade' }),
		externalId: integer('external_id').notNull(),
		name: text('name').notNull(),
		type: arrTypeEnum('type').notNull(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		uniqueIndex('arr_quality_profiles_instance_external_idx').on(
			table.arrInstanceId,
			table.externalId,
		),
	],
);

export const arrTags = pgTable(
	'arr_tags',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		arrInstanceId: uuid('arr_instance_id')
			.notNull()
			.references(() => arrInstances.id, { onDelete: 'cascade' }),
		externalId: integer('external_id').notNull(),
		label: text('label').notNull(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [uniqueIndex('arr_tags_instance_external_idx').on(table.arrInstanceId, table.externalId)],
);

export const arrMedia = pgTable(
	'arr_media',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		mediaId: uuid('media_id')
			.notNull()
			.references(() => media.id, { onDelete: 'cascade' }),
		arrInstanceId: uuid('arr_instance_id')
			.notNull()
			.references(() => arrInstances.id, { onDelete: 'cascade' }),
		externalId: integer('external_id').notNull(),
		qualityProfileId: uuid('quality_profile_id').references(() => arrQualityProfiles.id),
		tags: jsonb('tags').$type<number[]>().notNull().default([]),
		monitored: boolean('monitored').notNull().default(true),
		status: text('status'),
		hasFile: boolean('has_file').notNull().default(false),
		qualityName: text('quality_name'),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
		lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
	},
	(table) => [
		uniqueIndex('arr_media_instance_external_idx').on(table.arrInstanceId, table.externalId),
		uniqueIndex('arr_media_media_instance_idx').on(table.mediaId, table.arrInstanceId),
		index('arr_media_has_file_idx').on(table.hasFile),
		index('arr_media_quality_profile_id_idx').on(table.qualityProfileId),
	],
);

export const syncJobs = pgTable(
	'sync_jobs',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		jobType: jobTypeEnum('job_type').notNull(),
		entityType: text('entity_type'),
		entityId: text('entity_id'),
		status: jobStatusEnum('status').notNull().default('queued'),
		attempts: integer('attempts').notNull().default(0),
		scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull().defaultNow(),
		startedAt: timestamp('started_at', { withTimezone: true }),
		completedAt: timestamp('completed_at', { withTimezone: true }),
		error: text('error'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		index('sync_jobs_status_scheduled_idx').on(table.status, table.scheduledAt),
		index('sync_jobs_status_completed_idx').on(table.status, table.completedAt),
	],
);

export const activityEvents = pgTable(
	'activity_events',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		action: text('action').notNull(),
		entityType: text('entity_type'),
		entityId: text('entity_id'),
		detail: jsonb('detail').$type<Record<string, unknown>>(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [index('activity_events_created_at_idx').on(table.createdAt)],
);

export const apiMetrics = pgTable('api_metrics', {
	id: uuid('id').primaryKey().defaultRandom(),
	source: text('source').notNull(),
	requestCount: bigint('request_count', { mode: 'number' }).notNull().default(0),
	rateLimitedCount: bigint('rate_limited_count', { mode: 'number' }).notNull().default(0),
	lastRequestAt: timestamp('last_request_at', { withTimezone: true }),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** One row per household. Orbitarr has a single shared login, so settings live here. */
export const HOUSEHOLD_SETTINGS_ID = 'household';

export const appSettings = pgTable('app_settings', {
	id: text('id').primaryKey(),
	tmdbLanguage: text('tmdb_language'),
	encryptedTmdbAccessToken: text('encrypted_tmdb_access_token'),
	encryptedTmdbApiKey: text('encrypted_tmdb_api_key'),
	passwordHash: text('password_hash'),
	authUsername: text('auth_username'),
	sessionGeneration: integer('session_generation').notNull().default(0),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const tmdbLists = pgTable('tmdb_lists', {
	listKey: text('list_key').primaryKey(),
	tmdbIds: integer('tmdb_ids').array().notNull().default([]),
	fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
});
