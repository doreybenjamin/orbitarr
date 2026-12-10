import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { shouldQueueNextBatch } from './sync-media';

describe('media sync batching', () => {
	it('queues the next batch while titles remain and the last one made progress', () => {
		assert.equal(shouldQueueNextBatch(12, true), true);
	});

	it('stops when a batch synced nothing, such as without a TMDb key', () => {
		assert.equal(shouldQueueNextBatch(0, true), false);
	});

	it('stops when no title is left', () => {
		assert.equal(shouldQueueNextBatch(12, false), false);
	});
});
