import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const HEARTBEAT_FILE = join(tmpdir(), 'orbitarr-worker.heartbeat');
/** The worker beats after every tick and job; it sleeps 3 minutes at most between ticks. */
export const WORKER_STALE_MS = 15 * 60_000;

export function writeHeartbeat(file = HEARTBEAT_FILE, now = Date.now()): void {
	writeFileSync(file, String(now));
}

export function heartbeatAgeMs(file = HEARTBEAT_FILE, now = Date.now()): number | null {
	try {
		const at = Number(readFileSync(file, 'utf8'));
		return Number.isFinite(at) && at > 0 ? now - at : null;
	} catch {
		return null;
	}
}

export async function healthProblems(checks: {
	web: () => Promise<boolean>;
	database: () => Promise<boolean>;
	workerAgeMs: () => number | null;
}): Promise<string[]> {
	const passes = (check: () => Promise<boolean>) => check().catch(() => false);
	const [web, database] = await Promise.all([passes(checks.web), passes(checks.database)]);
	const age = checks.workerAgeMs();
	const problems: string[] = [];
	if (!web) problems.push('web server does not answer');
	if (!database) problems.push('database is unreachable');
	if (age === null) problems.push('worker has not started');
	else if (age > WORKER_STALE_MS) problems.push(`worker has made no progress for ${Math.round(age / 60_000)} min`);
	return problems;
}
