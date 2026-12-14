import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { DatabaseOperationError } from './db/client';
import { handleRouteError } from './server/api';

const pagesRoot = path.resolve('src/pages');

async function astroPages(directory = pagesRoot): Promise<string[]> {
	const entries = await readdir(directory, { withFileTypes: true });
	const nested = await Promise.all(
		entries.map(async (entry) => {
			const absolute = path.join(directory, entry.name);
			if (entry.isDirectory()) return astroPages(absolute);
			return entry.isFile() && entry.name.endsWith('.astro') ? [absolute] : [];
		}),
	);
	return nested.flat();
}

describe('server rendering boundaries', () => {
	it('does not call external TMDb or Arr clients from Astro page renders', async () => {
		const forbiddenImport = /from\s+['"][^'"]*lib\/(?:tmdb\/client|arr\/(?:http|radarr|sonarr))['"]/;
		const violations: string[] = [];
		for (const file of await astroPages()) {
			const source = await readFile(file, 'utf8');
			if (forbiddenImport.test(source.replaceAll('\\', '/'))) {
				violations.push(path.relative(process.cwd(), file));
			}
		}
		assert.deepEqual(violations, []);
	});

	it('does not use detached application timeouts around database work', async () => {
		const sourceRoot = path.resolve('src');
		const queue = [sourceRoot];
		const violations: string[] = [];
		while (queue.length > 0) {
			const directory = queue.pop();
			if (!directory) continue;
			for (const entry of await readdir(directory, { withFileTypes: true })) {
				const absolute = path.join(directory, entry.name);
				if (entry.isDirectory()) {
					queue.push(absolute);
				} else if (entry.isFile() && /\.(?:ts|astro)$/.test(entry.name)) {
					if (absolute === path.resolve(import.meta.filename)) continue;
					const source = await readFile(absolute, 'utf8');
					if (source.includes('withTimeout(')) {
						violations.push(path.relative(process.cwd(), absolute));
					}
				}
			}
		}
		assert.deepEqual(violations, []);
	});

	it('loads detail pages through catalog loaders that hydrate missing media', async () => {
		const detailPages = [
			'src/pages/movies/[tmdbId].astro',
			'src/pages/series/[tmdbId].astro',
		];
		for (const relative of detailPages) {
			const source = await readFile(path.resolve(relative), 'utf8');
			assert.match(source, /loadCatalogItemPage\(/);
			assert.doesNotMatch(source, /enqueueJob\(\{ jobType: 'sync_media'/);
		}
	});

	it('re-exports filterCatalogRows as filterPosterSource from filters', async () => {
		const listSource = await readFile(path.resolve('src/lib/catalog/list-source.ts'), 'utf8');
		assert.match(listSource, /export \{ filterCatalogRows as filterPosterSource \} from '\.\/filters'/);
		assert.doesNotMatch(listSource, /function filterPosterSource/);
	});

	it('loads trending pages through catalog loaders that refresh TMDb lists', async () => {
		const catalogPosterListPage = await readFile(
			path.resolve('src/components/CatalogPosterListPage.astro'),
			'utf8',
		);
		assert.match(catalogPosterListPage, /loadCatalogListSource\(/);

		const listSource = await readFile(path.resolve('src/lib/catalog/list-source.ts'), 'utf8');
		assert.match(listSource, /loadTrendingCatalog\(/);
		assert.doesNotMatch(listSource, /listTrendingCatalog\(/);
	});

	it('does not cache missing /_astro assets as immutable', async () => {
		const middleware = await readFile(path.resolve('src/middleware.ts'), 'utf8');
		// The behaviour itself is covered by server/cache-control.test.ts.
		assert.match(middleware, /cacheControlFor\(url\.pathname, response\.status\)/);
	});
});

async function sourceFiles(directory: string, extension: RegExp): Promise<string[]> {
	const entries = await readdir(directory, { withFileTypes: true });
	const nested = await Promise.all(
		entries.map(async (entry) => {
			const absolute = path.join(directory, entry.name);
			if (entry.isDirectory()) return sourceFiles(absolute, extension);
			return entry.isFile() && extension.test(entry.name) ? [absolute] : [];
		}),
	);
	return nested.flat();
}

describe('agent contract enforced in code', () => {
	it('rejects explicit any and suppressed type errors', async () => {
		const pattern = new RegExp(
			['@' + 'ts-ignore', '@' + 'ts-expect-error', ':\\s*' + 'any\\b', '\\bas\\s+' + 'any\\b'].join('|'),
		);
		const violations: string[] = [];
		for (const file of await sourceFiles(path.resolve('src'), /\.(?:ts|astro|svelte)$/)) {
			const source = await readFile(file, 'utf8');
			if (pattern.test(source)) violations.push(path.relative(process.cwd(), file));
		}
		assert.deepEqual(violations, []);
	});

	it('keeps the browser on UI imports only', async () => {
		const forbiddenImport = /from\s+['"][^'"]*lib\/(?:tmdb\/client|arr\/(?:http|radarr|sonarr)|db\/client)['"]/;
		const violations: string[] = [];
		for (const root of ['src/pages', 'src/components']) {
			for (const file of await sourceFiles(path.resolve(root), /\.(?:astro|svelte)$/)) {
				const source = await readFile(file, 'utf8');
				if (forbiddenImport.test(source.replaceAll('\\', '/')) || source.includes('getDb(') || source.includes('withTimeout(')) {
					violations.push(path.relative(process.cwd(), file));
				}
			}
		}
		assert.deepEqual(violations, []);
	});

	it('does not render raw HTML or delete Arr movies and series', async () => {
		const uiViolations: string[] = [];
		for (const file of await sourceFiles(path.resolve('src'), /\.(?:astro|svelte)$/)) {
			const source = await readFile(file, 'utf8');
			if (source.includes('set:html') || source.includes('innerHTML')) {
				uiViolations.push(path.relative(process.cwd(), file));
			}
		}
		assert.deepEqual(uiViolations, []);

		const arrSource = (
			await Promise.all(
				(await sourceFiles(path.resolve('src/lib/arr'), /\.ts$/)).map((file) => readFile(file, 'utf8')),
			)
		).join('\n');
		assert.doesNotMatch(arrSource, /method:\s*['"]DELETE['"]/);
		assert.doesNotMatch(arrSource, /function delete(?:Movie|Series)/);
	});

	it('keeps recommendations deterministic and migrations hand-written', async () => {
		const recommend = await sourceFiles(path.resolve('src/lib/recommend'), /\.ts$/);
		for (const file of recommend) {
			assert.doesNotMatch(await readFile(file, 'utf8'), /Math\.random\(/);
		}
		const packageJson = await readFile(path.resolve('package.json'), 'utf8');
		assert.doesNotMatch(packageJson, /drizzle-kit/);
		const migrations = await readdir(path.resolve('db/migrations'));
		assert.ok(migrations.length > 0);
		assert.deepEqual(
			migrations.filter((name) => !/^\d{14}_[a-z0-9_]+\.sql$/.test(name)),
			[],
		);
	});

	it('pins the database statement timeout and ships no second hosting target', async () => {
		const client = await readFile(path.resolve('src/lib/db/client.ts'), 'utf8');
		assert.match(client, /const STATEMENT_TIMEOUT_MS = 3_000/);
		const hosted = [
			'vercel.json',
			'netlify.toml',
			'fly.toml',
			'wrangler.toml',
			'render.yaml',
			'railway.json',
		].filter((name) => existsSync(path.resolve(name)));
		assert.deepEqual(hosted, []);
	});

	it('keeps example env free of live secrets', async () => {
		const example = await readFile(path.resolve('.env.example'), 'utf8');
		const assigned = example
			.split(/\r?\n/)
			.filter((line) => line.length > 0 && !line.trimStart().startsWith('#'));
		const secret = /(?:API_KEY|ACCESS_TOKEN|PASSWORD|SECRET|ENCRYPTION_KEY)=.+/;
		assert.deepEqual(assigned.filter((line) => secret.test(line)), []);
		assert.match(example, /DATABASE_URL=postgres:\/\/orbitarr@127\.0\.0\.1:/);
	});

	it('maps database failures to 503 and timeouts to 504', async () => {
		const timeout = handleRouteError(new DatabaseOperationError('catalog.rows', 'timeout', '57014'));
		const unavailable = handleRouteError(new DatabaseOperationError('catalog.rows', 'connection', '08006'));
		assert.equal(timeout.status, 504);
		assert.equal(unavailable.status, 503);
		const timeoutBody = (await timeout.json()) as { error?: string };
		const unavailableBody = (await unavailable.json()) as { error?: string };
		assert.equal(timeoutBody.error, 'Database request timed out');
		assert.equal(unavailableBody.error, 'Database is temporarily unavailable');
	});
});
