/** The PostgreSQL server of the container, used when DATABASE_URL is not set. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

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
			'This installation already has data but no embedded database. To keep an external database, set DATABASE_URL. To move to the embedded one, follow docs/docker.md, "From the two-container layout".',
		);
	}
	return 'init';
}
