/** Docker HEALTHCHECK: the web server answers, the database is reachable, the worker progresses. */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { EMBEDDED_DATABASE_URL } from './embedded-postgres';
import { healthProblems, heartbeatAgeMs } from './health';

const run = promisify(execFile);

const problems = await healthProblems({
	web: async () => {
		const response = await fetch(`http://127.0.0.1:${process.env.PORT ?? 4321}/login`, {
			signal: AbortSignal.timeout(4_000),
		});
		return response.status < 500;
	},
	database: async () => {
		await run('psql', ['-d', process.env.DATABASE_URL || EMBEDDED_DATABASE_URL, '-tAc', 'SELECT 1'], {
			env: { ...process.env, PGCONNECT_TIMEOUT: '3' },
			timeout: 4_000,
		});
		return true;
	},
	workerAgeMs: () => heartbeatAgeMs(),
});

if (problems.length > 0) {
	console.error(problems.join('; '));
	process.exit(1);
}
