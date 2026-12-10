/** The PostgreSQL server of the container, used when DATABASE_URL is not set. */
import { execFile, spawn } from 'node:child_process';
import { existsSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

export const EMBEDDED_DATABASE_URL = 'postgres://orbitarr@127.0.0.1:5432/orbitarr';
/** Must match the postgresql package of the Dockerfile. */
export const POSTGRES_MAJOR = '17';

export function planDataDir(dataDir: string, adopt: boolean): 'init' | 'reuse' {
	const versionFile = join(dataDir, 'postgres', 'PG_VERSION');
	if (existsSync(versionFile)) {
		const found = readFileSync(versionFile, 'utf8').trim();
		if (found !== POSTGRES_MAJOR) {
			throw new Error(
				`The embedded database was created by PostgreSQL ${found}, this image runs ${POSTGRES_MAJOR}`,
			);
		}
		return 'reuse';
	}
	// Secrets without a cluster: the database lives elsewhere. Starting empty would look like data
	// loss and reopen the setup page.
	const installed = ['encryption.key', 'auth.secret'].some((file) => existsSync(join(dataDir, file)));
	if (installed && !adopt) {
		throw new Error(
			'This installation already has data but no embedded database. To keep an external database, set DATABASE_URL (ORBITARR_DATABASE_URL in .env with docker-compose.yml). To move to the embedded one, follow docs/docker.md, "From the two-container layout".',
		);
	}
	return 'init';
}

const run = promisify(execFile);
const CONNECT = ['-h', '127.0.0.1', '-U', 'orbitarr'];

export type EmbeddedPostgres = {
	/** Resolves with the reason once the server is gone. */
	exited: Promise<string>;
	/** Fast shutdown: open sessions are closed and the data is left clean. */
	stop(): Promise<void>;
};

/** True once this server, and not another one on the same port, accepts connections. */
function isReady(pidFile: string): boolean {
	try {
		return readFileSync(pidFile, 'utf8').split('\n')[7]?.trim() === 'ready';
	} catch {
		return false;
	}
}

export async function startEmbeddedPostgres(options: {
	dataDir: string;
	adopt: boolean;
	signal: AbortSignal;
}): Promise<EmbeddedPostgres> {
	const { dataDir, adopt, signal } = options;
	const cluster = join(dataDir, 'postgres');

	if (planDataDir(dataDir, adopt) === 'init') {
		// Built aside, then renamed: an interrupted first start leaves nothing half made.
		const draft = `${cluster}.new`;
		rmSync(draft, { recursive: true, force: true });
		await run('initdb', ['-D', draft, '--username=orbitarr', '--auth=trust', '--encoding=UTF8', '--locale=C'], {
			signal,
		});
		renameSync(draft, cluster);
	}

	// Left over by a killed container, whose process numbers the new one reuses. This container is
	// the only user of the volume.
	const pidFile = join(cluster, 'postmaster.pid');
	rmSync(pidFile, { force: true });

	const server = spawn(
		'postgres',
		['-D', cluster, '-c', 'listen_addresses=127.0.0.1', '-c', 'unix_socket_directories='],
		// Its own process group: it must only stop when asked to, after the app.
		{ stdio: 'inherit', detached: true },
	);
	let gone = false;
	const exited = new Promise<string>((resolve) => {
		server.once('exit', (code, killedBy) => resolve(killedBy ?? `code ${code}`));
		server.once('error', (error) => resolve(error.message));
	}).then((reason) => {
		gone = true;
		return reason;
	});
	const stop = async () => {
		if (!gone) server.kill('SIGINT');
		await exited;
	};

	try {
		while (!isReady(pidFile)) {
			if (gone) throw new Error(`PostgreSQL did not start (${await exited})`);
			await sleep(200, undefined, { signal });
		}
		const found = await run(
			'psql',
			[...CONNECT, '-d', 'postgres', '-tAc', "SELECT 1 FROM pg_database WHERE datname = 'orbitarr'"],
			{ signal },
		);
		if (found.stdout.trim() !== '1') {
			await run('createdb', [...CONNECT, 'orbitarr'], { signal });
		}
	} catch (error) {
		await stop();
		throw error;
	}

	return { exited, stop };
}
