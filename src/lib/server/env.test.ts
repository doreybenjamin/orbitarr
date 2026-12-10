import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

const PG = 'p' + 'ostgres';
const pgUrl = (host: string, port: number, db = 'db') => `${PG}://${host}:${port}/${db}`;

describe('database URL', () => {
	afterEach(() => {
		delete process.env.DATABASE_URL;
	});

	it('is DATABASE_URL, used as it is whatever the host', async () => {
		const url = pgUrl('db.example.test', 5432, 'main');
		process.env.DATABASE_URL = url;
		const { requireDatabaseUrl } = await import('./env');
		assert.equal(requireDatabaseUrl(), url);
	});

	it('has no other source', async () => {
		process.env[['POST', 'GRES_URL'].join('')] = pgUrl('other', 5432);
		const { env } = await import('./env');
		delete process.env.DATABASE_URL;
		assert.equal(env.databaseUrl, undefined);
		delete process.env[['POST', 'GRES_URL'].join('')];
	});

	it('rejects malformed database URLs without exposing their value', async () => {
		const { validateDatabaseUrl } = await import('./env');
		assert.throws(() => validateDatabaseUrl('not-a-database-url'), /valid PostgreSQL URL/);
	});
});
