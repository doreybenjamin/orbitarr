/** Container entry point: wait for PostgreSQL, apply migrations, then run web and worker. */
import { execFile, spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { requireDatabaseUrl } from '../lib/server/env';
import { logger } from '../lib/server/logger';
import { HEARTBEAT_FILE } from './health';
import { supervise } from './supervisor';

/** Slightly under the 30 s `stop_grace_period` of docker-compose.yml. */
const GRACE_MS = 25_000;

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

try {
	await waitForDatabase(requireDatabaseUrl());
	await migrate();
} catch (error) {
	// A stop request during startup ends the container; its processes go with it.
	if (stop.signal.aborted) process.exit(0);
	logger.error({ err: error }, 'startup failed');
	process.exit(1);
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
process.exit(code);
