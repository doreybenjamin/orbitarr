import { asc, eq } from 'drizzle-orm';
import { getDb, runDbOperation } from '../db/client';
import { arrInstances, arrQualityProfiles, arrTags } from '../db/schema';
import { decryptSecret, encryptSecret } from '../server/crypto';
import { logger } from '../server/logger';
import { ArrError, normalizeBaseUrl } from './http';
import type { ArrKind, ArrSnapshot, PublicArrInstance } from './public';
import { createRadarrClient } from './radarr';
import { createSonarrClient } from './sonarr';

export type { ArrKind, PublicArrInstance } from './public';

function toPublic(row: typeof arrInstances.$inferSelect): PublicArrInstance {
	return {
		id: row.id,
		type: row.type,
		name: row.name,
		baseUrl: row.baseUrl,
		enabled: row.enabled,
		defaultRootFolderPath: row.defaultRootFolderPath,
		lastTestedAt: row.lastTestedAt?.toISOString() ?? null,
		lastTestOk: row.lastTestOk,
		lastTestError: row.lastTestError,
		version: row.version,
	};
}

export async function getArrInstance(type: ArrKind): Promise<PublicArrInstance | null> {
	const rows = await getDb().select().from(arrInstances).where(eq(arrInstances.type, type)).limit(1);
	return rows[0] ? toPublic(rows[0]) : null;
}

export type ArrInstanceRow = typeof arrInstances.$inferSelect;

export async function getArrRow(type: ArrKind): Promise<ArrInstanceRow | null> {
	const rows = await getDb().select().from(arrInstances).where(eq(arrInstances.type, type)).limit(1);
	return rows[0] ?? null;
}

export async function openRadarr() {
	const row = await getArrRow('radarr');
	if (!row || !row.enabled) {
		return null;
	}
	return { row, client: createRadarrClient(row.baseUrl, decryptSecret(row.encryptedApiKey)) };
}

export async function openSonarr() {
	const row = await getArrRow('sonarr');
	if (!row || !row.enabled) {
		return null;
	}
	return { row, client: createSonarrClient(row.baseUrl, decryptSecret(row.encryptedApiKey)) };
}

export async function upsertArrInstance(input: {
	type: ArrKind;
	name: string;
	baseUrl: string;
	apiKey?: string;
	defaultRootFolderPath?: string | null;
	enabled?: boolean;
}): Promise<PublicArrInstance> {
	const existing = await getArrRow(input.type);
	const baseUrl = normalizeBaseUrl(input.baseUrl);
	if (!existing && !input.apiKey) {
		throw new ArrError('API key is required', 400);
	}

	const encryptedApiKey = input.apiKey ? encryptSecret(input.apiKey) : existing!.encryptedApiKey;
	const values = {
		type: input.type,
		name: input.name.trim(),
		baseUrl,
		encryptedApiKey,
		enabled: input.enabled ?? true,
		defaultRootFolderPath: input.defaultRootFolderPath ?? existing?.defaultRootFolderPath ?? null,
		updatedAt: new Date(),
	};

	if (existing) {
		const [updated] = await getDb()
			.update(arrInstances)
			.set(values)
			.where(eq(arrInstances.id, existing.id))
			.returning();
		return toPublic(updated);
	}

	const [created] = await getDb().insert(arrInstances).values(values).returning();
	return toPublic(created);
}

export async function testArrConnection(
	type: ArrKind,
	override?: { baseUrl: string; apiKey: string },
): Promise<{ ok: boolean; version: string | null; error: string | null }> {
	const row = await getArrRow(type);
	const baseUrl = override?.baseUrl ? normalizeBaseUrl(override.baseUrl) : row?.baseUrl;
	const apiKey = override?.apiKey ?? (row ? decryptSecret(row.encryptedApiKey) : undefined);
	if (!baseUrl || !apiKey) {
		throw new ArrError('Missing URL or API key', 400);
	}

	const persistResult = Boolean(row) && !override;

	try {
		const client =
			type === 'radarr' ? createRadarrClient(baseUrl, apiKey) : createSonarrClient(baseUrl, apiKey);
		const status = await client.getSystemStatus();
		const version = status.version ?? null;
		if (persistResult && row) {
			await getDb()
				.update(arrInstances)
				.set({
					lastTestedAt: new Date(),
					lastTestOk: true,
					lastTestError: null,
					version,
					updatedAt: new Date(),
				})
				.where(eq(arrInstances.id, row.id));
		}
		return { ok: true, version, error: null };
	} catch (error) {
		const message = error instanceof ArrError ? error.message : 'Connection failed';
		logger.warn({ type }, 'arr connection test failed');
		if (persistResult && row) {
			await getDb()
				.update(arrInstances)
				.set({
					lastTestedAt: new Date(),
					lastTestOk: false,
					lastTestError: message,
					updatedAt: new Date(),
				})
				.where(eq(arrInstances.id, row.id));
		}
		return { ok: false, version: null, error: message };
	}
}

export async function syncArrCatalog(type: ArrKind) {
	const row = await getArrRow(type);
	if (!row) {
		throw new ArrError('Instance is not configured', 404);
	}
	const apiKey = decryptSecret(row.encryptedApiKey);
	const client =
		type === 'radarr' ? createRadarrClient(row.baseUrl, apiKey) : createSonarrClient(row.baseUrl, apiKey);

	const [profiles, tags] = await Promise.all([client.listQualityProfiles(), client.listTags()]);
	const db = getDb();

	await db.transaction(async (tx) => {
		for (const profile of profiles) {
			await tx
				.insert(arrQualityProfiles)
				.values({
					arrInstanceId: row.id,
					externalId: profile.id,
					name: profile.name,
					type,
				})
				.onConflictDoUpdate({
					target: [arrQualityProfiles.arrInstanceId, arrQualityProfiles.externalId],
					set: { name: profile.name, updatedAt: new Date() },
				});
		}

		for (const tag of tags) {
			await tx
				.insert(arrTags)
				.values({
					arrInstanceId: row.id,
					externalId: tag.id,
					label: tag.label,
				})
				.onConflictDoUpdate({
					target: [arrTags.arrInstanceId, arrTags.externalId],
					set: { label: tag.label, updatedAt: new Date() },
				});
		}
	});

	return {
		qualityProfiles: profiles.map((profile) => ({ externalId: profile.id, name: profile.name })),
		tags: tags.map((tag) => ({ externalId: tag.id, label: tag.label })),
	};
}

export async function listLocalQualityProfiles(type: ArrKind) {
	const row = await getArrRow(type);
	if (!row) {
		return [];
	}
	return getDb()
		.select({
			id: arrQualityProfiles.id,
			externalId: arrQualityProfiles.externalId,
			name: arrQualityProfiles.name,
		})
		.from(arrQualityProfiles)
		.where(eq(arrQualityProfiles.arrInstanceId, row.id));
}

export async function listLocalTags(type: ArrKind) {
	const row = await getArrRow(type);
	if (!row) {
		return [];
	}
	return getDb()
		.select({
			id: arrTags.id,
			externalId: arrTags.externalId,
			label: arrTags.label,
		})
		.from(arrTags)
		.where(eq(arrTags.arrInstanceId, row.id));
}

export async function loadLocalArrSnapshot(type: ArrKind): Promise<ArrSnapshot> {
	return runDbOperation(
		'arr.snapshot',
		async (db) => {
			const [instance] = await db
				.select()
				.from(arrInstances)
				.where(eq(arrInstances.type, type))
				.limit(1);
			if (!instance) {
				return { instance: null, qualityProfiles: [], tags: [] };
			}

			const qualityProfiles = await db
				.select({
					id: arrQualityProfiles.id,
					externalId: arrQualityProfiles.externalId,
					name: arrQualityProfiles.name,
				})
				.from(arrQualityProfiles)
				.where(eq(arrQualityProfiles.arrInstanceId, instance.id))
				.orderBy(asc(arrQualityProfiles.name));

			const tags = await db
				.select({
					id: arrTags.id,
					externalId: arrTags.externalId,
					label: arrTags.label,
				})
				.from(arrTags)
				.where(eq(arrTags.arrInstanceId, instance.id))
				.orderBy(asc(arrTags.label));

			return {
				instance: toPublic(instance),
				qualityProfiles,
				tags,
			};
		},
		{ arrType: type },
	);
}

/** Charge profils/tags pour l’UI ; resynchronise Radarr/Sonarr si le cache local est vide. */
export async function loadArrSnapshotForUi(type: ArrKind): Promise<ArrSnapshot> {
	let snapshot = await loadLocalArrSnapshot(type);
	if (!snapshot.instance?.enabled || snapshot.qualityProfiles.length > 0) {
		return snapshot;
	}

	try {
		await syncArrCatalog(type);
		snapshot = await loadLocalArrSnapshot(type);
	} catch (error) {
		logger.warn({ arrType: type, err: error }, 'arr catalog refresh skipped for ui');
	}

	return snapshot;
}
