import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runWorkerLoop } from './loop';

describe('runWorkerLoop', () => {
	it('keeps ticking after a failed tick and beats after every tick', async () => {
		const stop = new AbortController();
		let ticks = 0;
		let beats = 0;
		const errors: unknown[] = [];
		await runWorkerLoop({
			signal: stop.signal,
			tick: async () => {
				ticks += 1;
				if (ticks === 1) throw new Error('database unavailable');
				if (ticks === 3) stop.abort();
				return { processed: 0 };
			},
			beat: () => (beats += 1),
			onError: (error) => errors.push(error),
			idleMs: 1,
			busyMs: 1,
		});

		assert.equal(ticks, 3);
		assert.equal(beats, 4); // once at start, then after each tick
		assert.equal(errors.length, 1);
	});

	it('wakes from its pause as soon as it is asked to stop', async () => {
		const stop = new AbortController();
		const started = Date.now();
		const done = runWorkerLoop({
			signal: stop.signal,
			tick: async () => ({ processed: 0 }),
			beat: () => {},
			onError: () => {},
			idleMs: 60_000,
			busyMs: 60_000,
		});
		setTimeout(() => stop.abort(), 10);
		await done;

		assert.ok(Date.now() - started < 5_000);
	});
});
