import { loadEnvFile } from 'node:process'; // pragma: allowlist secret
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';

function loadLocalEnvFiles(): void {
	// loadEnvFile never overwrites existing keys, so load highest-priority first.
	// These files are for local `astro dev`; in Docker the environment is already set.
	for (const file of ['.env.local', '.env']) {
		try {
			loadEnvFile(file);
		} catch {
			// Optional: file may be absent in production.
		}
	}
}

loadLocalEnvFiles();

function readEnv(name: string): string | undefined {
	const value = process.env[name];
	return value && value.length > 0 ? value : undefined;
}

/**
 * Secret from the environment, else (when ORBITARR_DATA_DIR is set) from a generated file in that
 * directory. The file is created on first use with an exclusive write, so the web app and the
 * worker can share one volume without racing.
 */
function readOrCreateSecret(name: string, fileName: string): string | undefined {
	const fromEnv = readEnv(name);
	if (fromEnv) return fromEnv;
	const dir = readEnv('ORBITARR_DATA_DIR');
	if (!dir) return undefined;
	const path = join(dir, fileName);
	const read = () => readFileSync(path, 'utf8').trim() || undefined;
	try {
		return read();
	} catch {
		// Missing: generate below.
	}
	try {
		mkdirSync(dir, { recursive: true });
		writeFileSync(path, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
	} catch {
		// Another process created it first, or the directory is not writable.
	}
	try {
		return read();
	} catch {
		return undefined;
	}
}

function parsePostgresUrl(url: string): URL | null {
	if (!/^postgres(?:ql)?:\/\//i.test(url)) {
		return null;
	}
	try {
		return new URL(url);
	} catch {
		return null;
	}
}

export function validateDatabaseUrl(url: string): string {
	const parsed = parsePostgresUrl(url);
	if (!parsed || !parsed.hostname || parsed.pathname.length <= 1) {
		throw new Error('Database URL must be a valid PostgreSQL URL with a database name');
	}
	return url;
}

export const env = {
	get databaseUrl(): string | undefined {
		return readEnv('DATABASE_URL');
	},
	get tmdbAccessToken(): string | undefined {
		return readEnv('TMDB_ACCESS_TOKEN');
	},
	/** TMDb v3 key, used only when no v4 read access token is set. */
	get tmdbApiKey(): string | undefined {
		return readEnv('TMDB_API_KEY');
	},
	/** Server default for TMDB content language. Unset means the app default (en-US) applies until Settings saves a choice. */
	get tmdbLanguage(): string | undefined {
		return readEnv('TMDB_LANGUAGE');
	},
	get encryptionKey(): string | undefined {
		return readOrCreateSecret('ORBITARR_ENCRYPTION_KEY', 'encryption.key');
	},
	/** Goes with ORBITARR_AUTH_PASSWORD, ignored without it. */
	get authUsername(): string | undefined {
		return readEnv('ORBITARR_AUTH_USERNAME');
	},
	get authPassword(): string | undefined {
		return readEnv('ORBITARR_AUTH_PASSWORD');
	},
	get authSecret(): string | undefined {
		return readOrCreateSecret('ORBITARR_AUTH_SECRET', 'auth.secret');
	},
	get logLevel(): string {
		return readEnv('LOG_LEVEL') ?? 'info';
	},
};

export function requireDatabaseUrl(): string {
	if (!env.databaseUrl) {
		throw new Error('DATABASE_URL is required'); // pragma: allowlist secret
	}
	return validateDatabaseUrl(env.databaseUrl);
}

export function requireEncryptionKey(): string {
	if (!env.encryptionKey) {
		throw new Error('ORBITARR_ENCRYPTION_KEY is required');
	}
	return env.encryptionKey;
}

export function requireAuthSecret(): string {
	if (!env.authSecret) {
		throw new Error('ORBITARR_AUTH_SECRET is required');
	}
	return env.authSecret;
}
