import { eq } from 'drizzle-orm';
import { runDbOperation } from '../db/client';
import { HOUSEHOLD_SETTINGS_ID, appSettings, media, talentFollows, talents, tmdbLists } from '../db/schema';
import { enqueueJob } from '../jobs/queue';
import { env } from '../server/env';
import {
	type TmdbContentLanguage,
	type TmdbLanguageSource,
	isTmdbContentLanguage,
	resolveTmdbContentLanguage,
} from '../tmdb/language';

const CACHE_MS = 15_000;

let cache: { language: TmdbContentLanguage; until: number } | null = null;

export function rememberTmdbLanguage(language: TmdbContentLanguage): void {
	cache = { language, until: Date.now() + CACHE_MS };
}

export function clearTmdbLanguageCache(): void {
	cache = null;
}

/** Language sent on the next TMDB request. Does not throw when the database is down. */
export async function activeTmdbLanguage(): Promise<TmdbContentLanguage> {
	if (cache && Date.now() < cache.until) {
		return cache.language;
	}
	const state = await loadTmdbLanguageState();
	rememberTmdbLanguage(state.language);
	return state.language;
}

export async function loadTmdbLanguageState(): Promise<{
	language: TmdbContentLanguage;
	source: TmdbLanguageSource;
}> {
	const fallback = resolveTmdbContentLanguage(null, env.tmdbLanguage);
	// node:test must not open the household database just to resolve a default.
	if (!env.databaseUrl || process.env.NODE_TEST_CONTEXT) {
		return fallback;
	}
	try {
		const stored = await runDbOperation('settings.tmdb_language.read', async (db) => {
			const [row] = await db
				.select({ tmdbLanguage: appSettings.tmdbLanguage })
				.from(appSettings)
				.where(eq(appSettings.id, HOUSEHOLD_SETTINGS_ID))
				.limit(1);
			return row?.tmdbLanguage ?? null;
		});
		return resolveTmdbContentLanguage(stored, env.tmdbLanguage);
	} catch {
		return fallback;
	}
}

export async function saveTmdbLanguage(language: string): Promise<TmdbContentLanguage> {
	if (!isTmdbContentLanguage(language)) {
		throw new Error('Unsupported TMDB language');
	}
	const now = new Date();
	await runDbOperation('settings.tmdb_language.write', async (db) => {
		await db
			.insert(appSettings)
			.values({ id: HOUSEHOLD_SETTINGS_ID, tmdbLanguage: language, updatedAt: now })
			.onConflictDoUpdate({
				target: appSettings.id,
				set: { tmdbLanguage: language, updatedAt: now },
			});
	});
	rememberTmdbLanguage(language);
	return language;
}

/**
 * Marks cached TMDB text stale and queues sync jobs.
 * Follows, hidden titles, Radarr/Sonarr rows, and preferences are not deleted.
 */
export async function queueCachedTmdbTextRefresh(): Promise<void> {
	const now = new Date();
	await runDbOperation('settings.tmdb_language.refresh', async (db) => {
		await db.update(media).set({ lastSyncedAt: null, updatedAt: now });
		await db.update(talents).set({ lastSyncedAt: null, nextSyncAt: now, updatedAt: now });
		await db.delete(tmdbLists);
	});
	await enqueueJob({ jobType: 'sync_media', entityType: 'media', entityId: 'stale' });
	const due = await runDbOperation('settings.tmdb_language.refresh_talents', async (db) => {
		return db
			.select({ id: talents.id })
			.from(talents)
			.innerJoin(talentFollows, eq(talentFollows.talentId, talents.id))
			.limit(25);
	});
	for (const talent of due) {
		await enqueueJob({ jobType: 'sync_talent', entityType: 'talent', entityId: talent.id });
	}
}
