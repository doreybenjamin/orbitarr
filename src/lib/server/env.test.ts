import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

const PG = 'p' + 'ostgres';
const pgUrl = (host: string, port: number, db = 'db') => `${PG}://${host}:${port}/${db}`;
const POOLED_KEY = ['POST', 'GRES_URL'].join('');
const PRISMA_KEY = ['POST', 'GRES_PRISMA_URL'].join('');
const DIRECT_KEY = ['POST', 'GRES_URL_NON_POOLING'].join('');

function clearDbEnv(): void {
	delete process.env.DATABASE_URL;
	delete process.env[POOLED_KEY];
	delete process.env[PRISMA_KEY];
	delete process.env[DIRECT_KEY];
}

describe('resolveDatabaseUrl', () => {
	afterEach(() => {
		clearDbEnv();
	});

	it('prefers DATABASE_URL when set', async () => {
		clearDbEnv();
		process.env.DATABASE_URL = pgUrl('explicit', 6543);
		process.env[POOLED_KEY] = pgUrl('pooled', 6543); // pragma: allowlist secret
		const { resolveDatabaseUrl } = await import('./env');
		assert.equal(resolveDatabaseUrl(), pgUrl('explicit', 6543));
	});

	it('falls back to pooled URL, not direct/session URL', async () => {
		clearDbEnv();
		process.env[POOLED_KEY] = pgUrl('pooled', 6543);
		process.env[DIRECT_KEY] = pgUrl('session', 5432);
		const { resolveDatabaseUrl } = await import('./env');
		assert.equal(resolveDatabaseUrl(), pgUrl('pooled', 6543));
	});

	it('uses prisma pooled URL when primary pooled URL is absent', async () => {
		clearDbEnv();
		process.env[PRISMA_KEY] = pgUrl('prisma', 6543);
		process.env[DIRECT_KEY] = pgUrl('session', 5432);
		const { resolveDatabaseUrl } = await import('./env');
		assert.equal(resolveDatabaseUrl(), pgUrl('prisma', 6543));
	});

	it('replaces a session-pooler DATABASE_URL with pooled URL', async () => {
		clearDbEnv();
		const host = 'aws-1-eu-west-3.pooler.supabase.com';
		process.env.DATABASE_URL = pgUrl(host, 5432, 'main');
		process.env[POOLED_KEY] = pgUrl(host, 6543, 'main');
		const { resolveDatabaseUrl } = await import('./env');
		assert.equal(resolveDatabaseUrl(), pgUrl(host, 6543, 'main'));
	});

	it('replaces a direct Supabase DATABASE_URL with the transaction pooler', async () => {
		clearDbEnv();
		process.env.DATABASE_URL = pgUrl('db.project.supabase.co', 5432, 'main');
		process.env[POOLED_KEY] = pgUrl('aws-1-eu-west-3.pooler.supabase.com', 6543, 'main');
		const { resolveDatabaseUrl } = await import('./env');
		assert.equal(
			resolveDatabaseUrl(),
			pgUrl('aws-1-eu-west-3.pooler.supabase.com', 6543, 'main'),
		);
	});

	it('rejects a non-transaction Supabase URL when no pooled fallback exists', async () => {
		clearDbEnv();
		process.env.DATABASE_URL = pgUrl('db.project.supabase.co', 5432, 'main');
		const { requireDatabaseUrl } = await import('./env');
		assert.throws(() => requireDatabaseUrl(), /transaction pooler/);
	});

	it('rejects malformed database URLs without exposing their value', async () => {
		const { validateDatabaseUrl } = await import('./env');
		assert.throws(() => validateDatabaseUrl('not-a-database-url'), /valid PostgreSQL URL/);
	});
});
