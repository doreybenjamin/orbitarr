import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { offsetForPage, paginateList } from './pagination';

describe('paginateList', () => {
	it('slices rows and clamps the page number', () => {
		const rows = Array.from({ length: 95 }, (_, index) => index + 1);
		const page2 = paginateList(rows, 2, 40);
		assert.equal(page2.page, 2);
		assert.equal(page2.total, 95);
		assert.equal(page2.totalPages, 3);
		assert.equal(page2.hasMore, true);
		assert.deepEqual(page2.rows.slice(0, 2), [41, 42]);
		assert.equal(paginateList(rows, 99, 40).page, 3);
		assert.equal(paginateList(rows, 3, 40).hasMore, false);
	});

	it('computes SQL offsets from page numbers', () => {
		assert.equal(offsetForPage(1), 0);
		assert.equal(offsetForPage(2), 40);
		assert.equal(offsetForPage(0), 0);
	});
});
