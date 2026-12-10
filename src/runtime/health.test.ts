import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { healthProblems, heartbeatAgeMs, writeHeartbeat, WORKER_STALE_MS } from './health';

const healthy = { web: async () => true, database: async () => true, workerAgeMs: () => 1_000 };

describe('healthProblems', () => {
	it('reports nothing when web, database and worker are fine', async () => {
		assert.deepEqual(await healthProblems(healthy), []);
	});

	it('names every failing part', async () => {
		const problems = await healthProblems({
			web: async () => false,
			database: async () => {
				throw new Error('refused');
			},
			workerAgeMs: () => WORKER_STALE_MS + 1,
		});
		assert.equal(problems.length, 3);
		assert.match(problems.join(' '), /web.*database.*worker/i);
	});

	it('reports a worker that never started', async () => {
		assert.equal((await healthProblems({ ...healthy, workerAgeMs: () => null })).length, 1);
	});
});

describe('worker heartbeat', () => {
	it('has no age before the first beat, then ages from the last one', () => {
		const dir = mkdtempSync(join(tmpdir(), 'orbitarr-beat-'));
		const file = join(dir, 'beat');
		try {
			assert.equal(heartbeatAgeMs(file, 10_000), null);
			writeHeartbeat(file, 4_000);
			assert.equal(heartbeatAgeMs(file, 10_000), 6_000);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
