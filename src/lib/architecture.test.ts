import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';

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
