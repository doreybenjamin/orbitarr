/** Container entry point: start or wait for PostgreSQL, apply migrations, then run web and worker. */
import { execFile, spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { requireDatabaseUrl } from '../lib/server/env';
import { logger } from '../lib/server/logger';
import { EMBEDDED_DATABASE_URL, startEmbeddedPostgres, type EmbeddedPostgres } from './embedded-postgres';
import { HEARTBEAT_FILE } from './health';
import { supervise } from './supervisor';

/** Under the 30 s `stop_grace_period` of docker-compose.yml, with time left to stop PostgreSQL. */
const GRACE_MS = 22_000;

const stop = new AbortController();
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
	process.on(signal, () => {
		logger.info({ signal }, 'stopping');
		stop.abort();
	});
}

async function waitForDatabase(url: string): Promise<void> {
	for (let attempt = 0; ; attempt += 1) {
		try {
			await promisify(execFile)('pg_isready', ['-d', url, '-t', '3']);
			return;
		} catch {
			if (attempt % 10 === 0) logger.warn('waiting for PostgreSQL');
			await sleep(2_000, undefined, { signal: stop.signal });
		}
	}
}

function migrate(): Promise<void> {
	return new Promise((resolve, reject) => {
		const child = spawn('sh', ['docker/migrate.sh'], { stdio: 'inherit', signal: stop.signal });
		child.on('error', reject);
		child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`migrations failed (code ${code})`))));
	});
}

let postgres: EmbeddedPostgres | undefined;
let databaseLost = false;
let closing = false;

/** The embedded server stops last, once nothing uses it. */
async function exit(code: number): Promise<never> {
	closing = true;
	await postgres?.stop();
	process.exit(code);
}

try {
	if (!process.env.DATABASE_URL) {
		postgres = await startEmbeddedPostgres({
			dataDir: process.env.ORBITARR_DATA_DIR || '/data',
			adopt: process.env.ORBITARR_NEW_DATABASE === 'true',
			secretsFromEnv: Boolean(process.env.ORBITARR_ENCRYPTION_KEY || process.env.ORBITARR_AUTH_SECRET),
			signal: stop.signal,
		});
		// Inherited by the migrations, the web server and the worker.
		process.env.DATABASE_URL = EMBEDDED_DATABASE_URL;
		void postgres.exited.then((reason) => {
			if (closing || stop.signal.aborted) return;
			databaseLost = true;
			logger.error({ reason }, 'PostgreSQL exited unexpectedly');
			stop.abort();
		});
	}
	await waitForDatabase(requireDatabaseUrl());
	await migrate();
} catch (error) {
	// A stop request during startup ends the container; its processes go with it.
	if (stop.signal.aborted) await exit(databaseLost ? 1 : 0);
	logger.error({ err: error }, 'startup failed');
	await exit(1);
}

// A beat left by the previous run of this container must not count as progress.
rmSync(HEARTBEAT_FILE, { force: true });

const service = (name: string, args: string[]) => ({
	name,
	start: () => spawn(process.execPath, args, { stdio: 'inherit' }),
});

const code = await supervise({
	services: [
		service('web', ['docker/web.mjs']),
		service('worker', ['--import', 'tsx', 'src/worker/index.ts']),
	],
	stop: stop.signal,
	graceMs: GRACE_MS,
	log: (message) => logger.warn(message),
});
await exit(databaseLost ? 1 : code);
