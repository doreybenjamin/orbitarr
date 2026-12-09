import { eq } from 'drizzle-orm';
import { runDbOperation } from '../db/client';
import { HOUSEHOLD_SETTINGS_ID, appSettings } from '../db/schema';
import { decryptSecret, encryptSecret } from '../server/crypto';
import { env } from '../server/env';

export type CredentialSource = 'environment' | 'database' | 'missing';

export type CredentialSlotStatus = {
	source: CredentialSource;
	configured: boolean;
};

export type TmdbCredentialStatus = {
	configured: boolean;
	accessToken: CredentialSlotStatus;
	apiKey: CredentialSlotStatus;
};

/** Env wins when it is non-empty. Otherwise a stored ciphertext counts as configured. */
export function credentialSlotStatus(
	envValue: string | undefined,
	hasStored: boolean,
): CredentialSlotStatus {
	if (envValue && envValue.length > 0) {
		return { source: 'environment', configured: true };
	}
	if (hasStored) {
		return { source: 'database', configured: true };
	}
	return { source: 'missing', configured: false };
}

export function tmdbCredentialStatus(input: {
	envAccessToken?: string;
	envApiKey?: string;
	hasStoredAccessToken: boolean;
	hasStoredApiKey: boolean;
}): TmdbCredentialStatus {
	const accessToken = credentialSlotStatus(input.envAccessToken, input.hasStoredAccessToken);
	const apiKey = credentialSlotStatus(input.envApiKey, input.hasStoredApiKey);
	return {
		configured: accessToken.configured || apiKey.configured,
		accessToken,
		apiKey,
	};
}

type StoredTmdbSecrets = {
	accessToken: string | null;
	apiKey: string | null;
};

let cache: { secrets: StoredTmdbSecrets; until: number } | null = null;
const CACHE_MS = 15_000;

export function clearTmdbCredentialCache(): void {
	cache = null;
	statusCache = null;
}

async function readStoredFlags(): Promise<{ hasStoredAccessToken: boolean; hasStoredApiKey: boolean }> {
	if (!env.databaseUrl || process.env.NODE_TEST_CONTEXT) {
		return { hasStoredAccessToken: false, hasStoredApiKey: false };
	}
	try {
		return await runDbOperation('settings.tmdb_credentials.flags', async (db) => {
			const [row] = await db
				.select({
					token: appSettings.encryptedTmdbAccessToken,
					apiKey: appSettings.encryptedTmdbApiKey,
				})
				.from(appSettings)
				.where(eq(appSettings.id, HOUSEHOLD_SETTINGS_ID))
				.limit(1);
			return {
				hasStoredAccessToken: Boolean(row?.token),
				hasStoredApiKey: Boolean(row?.apiKey),
			};
		});
	} catch {
		return { hasStoredAccessToken: false, hasStoredApiKey: false };
	}
}

let statusCache: { status: TmdbCredentialStatus; until: number } | null = null;

export async function loadTmdbCredentialStatus(): Promise<TmdbCredentialStatus> {
	if (statusCache && Date.now() < statusCache.until) {
		return statusCache.status;
	}
	const flags = await readStoredFlags();
	const status = tmdbCredentialStatus({
		envAccessToken: env.tmdbAccessToken,
		envApiKey: env.tmdbApiKey,
		...flags,
	});
	statusCache = { status, until: Date.now() + CACHE_MS };
	return status;
}

async function loadStoredSecrets(): Promise<StoredTmdbSecrets> {
	if (cache && Date.now() < cache.until) {
		return cache.secrets;
	}
	const empty: StoredTmdbSecrets = { accessToken: null, apiKey: null };
	if (!env.databaseUrl || process.env.NODE_TEST_CONTEXT) {
		return empty;
	}
	try {
		const secrets = await runDbOperation('settings.tmdb_credentials.read', async (db) => {
			const [row] = await db
				.select({
					token: appSettings.encryptedTmdbAccessToken,
					apiKey: appSettings.encryptedTmdbApiKey,
				})
				.from(appSettings)
				.where(eq(appSettings.id, HOUSEHOLD_SETTINGS_ID))
				.limit(1);
			return {
				accessToken: row?.token ? decryptSecret(row.token) : null,
				apiKey: row?.apiKey ? decryptSecret(row.apiKey) : null,
			};
		});
		cache = { secrets, until: Date.now() + CACHE_MS };
		return secrets;
	} catch {
		return empty;
	}
}

export type ResolvedTmdbAuth = { bearer: string } | { apiKey: string };

/** Env token, then env v3 key, then the encrypted household token, then the encrypted v3 key. */
export async function resolveTmdbAuth(): Promise<ResolvedTmdbAuth | null> {
	if (env.tmdbAccessToken) {
		return { bearer: env.tmdbAccessToken };
	}
	if (env.tmdbApiKey) {
		return { apiKey: env.tmdbApiKey };
	}
	const stored = await loadStoredSecrets();
	if (stored.accessToken) {
		return { bearer: stored.accessToken };
	}
	if (stored.apiKey) {
		return { apiKey: stored.apiKey };
	}
	return null;
}

export async function saveTmdbCredentials(input: {
	accessToken?: string;
	apiKey?: string;
	clearAccessToken?: boolean;
	clearApiKey?: boolean;
}): Promise<void> {
	if (input.accessToken && env.tmdbAccessToken) {
		throw new Error('TMDB_ACCESS_TOKEN is defined by environment');
	}
	if (input.apiKey && env.tmdbApiKey) {
		throw new Error('TMDB_API_KEY is defined by environment');
	}
	const now = new Date();
	await runDbOperation('settings.tmdb_credentials.write', async (db) => {
		const patch: {
			encryptedTmdbAccessToken?: string | null;
			encryptedTmdbApiKey?: string | null;
			updatedAt: Date;
		} = { updatedAt: now };
		if (input.clearAccessToken) {
			patch.encryptedTmdbAccessToken = null;
		} else if (input.accessToken) {
			patch.encryptedTmdbAccessToken = encryptSecret(input.accessToken);
		}
		if (input.clearApiKey) {
			patch.encryptedTmdbApiKey = null;
		} else if (input.apiKey) {
			patch.encryptedTmdbApiKey = encryptSecret(input.apiKey);
		}
		await db
			.insert(appSettings)
			.values({
				id: HOUSEHOLD_SETTINGS_ID,
				encryptedTmdbAccessToken: patch.encryptedTmdbAccessToken ?? null,
				encryptedTmdbApiKey: patch.encryptedTmdbApiKey ?? null,
				updatedAt: now,
			})
			.onConflictDoUpdate({
				target: appSettings.id,
				set: patch,
			});
	});
	clearTmdbCredentialCache();
}
