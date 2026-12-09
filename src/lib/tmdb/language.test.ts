import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
	DEFAULT_TMDB_CONTENT_LANGUAGE,
	TMDB_CONTENT_LANGUAGES,
	isTmdbContentLanguage,
	resolveTmdbContentLanguage,
} from './language';

describe('TMDB content language', () => {
	it('offers the required locales', () => {
		const codes = TMDB_CONTENT_LANGUAGES.map((item) => item.code);
		for (const code of ['en-US', 'fr-FR', 'de-DE', 'es-ES', 'it-IT', 'pt-BR', 'ja-JP']) {
			assert.equal(codes.includes(code as (typeof codes)[number]), true);
		}
	});

	it('uses a saved household choice over the server default', () => {
		assert.deepEqual(resolveTmdbContentLanguage('ja-JP', 'fr-FR'), {
			language: 'ja-JP',
			source: 'saved',
		});
	});

	it('uses TMDB_LANGUAGE when nothing is saved', () => {
		assert.deepEqual(resolveTmdbContentLanguage(null, 'de-DE'), {
			language: 'de-DE',
			source: 'env',
		});
		assert.deepEqual(resolveTmdbContentLanguage('   ', 'es-ES'), {
			language: 'es-ES',
			source: 'env',
		});
	});

	it('falls back to en-US for open source when env is unset or unknown', () => {
		assert.deepEqual(resolveTmdbContentLanguage(null, undefined), {
			language: DEFAULT_TMDB_CONTENT_LANGUAGE,
			source: 'default',
		});
		assert.deepEqual(resolveTmdbContentLanguage('xx-XX', 'not-a-locale'), {
			language: 'en-US',
			source: 'default',
		});
		assert.equal(isTmdbContentLanguage('en-US'), true);
		assert.equal(isTmdbContentLanguage('english'), false);
	});

	it('refreshes cached text without deleting follows, hidden titles, or arr rows', async () => {
		const source = await readFile(path.resolve('src/lib/settings/tmdb-language.ts'), 'utf8');
		assert.match(source, /lastSyncedAt: null/);
		assert.match(source, /delete\(tmdbLists\)/);
		assert.doesNotMatch(source, /delete\(talentFollows\)|delete\(hiddenMedia\)|delete\(arrMedia\)|delete\(arrInstances\)/);
	});
});
