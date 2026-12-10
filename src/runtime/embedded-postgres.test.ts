import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { planDataDir } from './embedded-postgres';

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'orbitarr-data-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function cluster(version: string): void {
	mkdirSync(join(dir, 'postgres'));
	writeFileSync(join(dir, 'postgres', 'PG_VERSION'), version);
}

describe('planDataDir', () => {
	it('initialises an empty data directory', () => {
		assert.equal(planDataDir(dir, false), 'init');
	});

	it('reuses a cluster of the same major version', () => {
		cluster('17\n');
		assert.equal(planDataDir(dir, false), 'reuse');
	});

	it('refuses a cluster of another major version', () => {
		cluster('16\n');
		assert.throws(() => planDataDir(dir, false), /16.*17/);
	});

	it('refuses an empty volume when the secrets come from the environment', () => {
		assert.throws(() => planDataDir(dir, false, true), /already has data/);
		assert.equal(planDataDir(dir, true, true), 'init');
	});

	it('does not ask again once the cluster exists', () => {
		cluster('17\n');
		assert.equal(planDataDir(dir, false, true), 'reuse');
	});

	for (const file of ['encryption.key', 'auth.secret']) {
		it(`refuses an installation whose database is elsewhere (${file})`, () => {
			writeFileSync(join(dir, file), 'x');
			assert.throws(() => planDataDir(dir, false), /already has data/);
			assert.equal(planDataDir(dir, true), 'init');
		});
	}
});
