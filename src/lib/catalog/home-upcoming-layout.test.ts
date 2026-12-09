import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	computeHomeUpcomingColumnGrid,
	computeHomeUpcomingLayout,
	HOME_UPCOMING_MOBILE_MAX_ITEMS,
	splitHomeUpcomingRows,
} from './home-upcoming-layout';

const bounds = { minCardPx: 108, maxCardPx: 168 };

describe('computeHomeUpcomingColumnGrid', () => {
	it('uses the same card width regardless of item count', () => {
		const sparse = computeHomeUpcomingColumnGrid(1400, 11, bounds);
		const dense = computeHomeUpcomingColumnGrid(1400, 11, bounds);
		assert.deepEqual(sparse, dense);
		assert.ok(sparse.cardWidthPx <= 168.01);
	});

	it('keeps three columns on mobile widths', () => {
		const gapPx = 10;
		const mobile = computeHomeUpcomingColumnGrid(390, gapPx, bounds);
		assert.equal(mobile.columns, 3);
		assert.ok(mobile.cardWidthPx * 3 + gapPx * 2 <= 390);
	});
});

describe('computeHomeUpcomingLayout', () => {
	it('keeps card size when a section has more titles than another', () => {
		const fewItems = computeHomeUpcomingLayout(1400, 11, 13, bounds);
		const manyItems = computeHomeUpcomingLayout(1400, 11, 53, bounds);
		assert.equal(fewItems.columns, manyItems.columns);
		assert.equal(fewItems.cardWidthPx, manyItems.cardWidthPx);
		assert.equal(manyItems.maxItems, manyItems.columns * 2);
	});

	it('fills the first row before the second within the shared grid', () => {
		const layout = computeHomeUpcomingLayout(1400, 11, 40, bounds);
		assert.equal(layout.row1Count, layout.columns);
		assert.equal(layout.row2Count, layout.columns);
		assert.equal(layout.row3Count, 0);
		assert.equal(layout.maxItems, layout.row1Count + layout.row2Count);
	});

	it('fits more slots on wide screens', () => {
		const narrow = computeHomeUpcomingLayout(900, 11, 40, bounds);
		const wide = computeHomeUpcomingLayout(1400, 11, 40, bounds);
		assert.ok(wide.columns > narrow.columns);
		assert.ok(wide.maxItems > narrow.maxItems);
	});

	it('caps mobile previews at nine items across three rows', () => {
		const layout = computeHomeUpcomingLayout(390, 10, 40, bounds);
		assert.equal(layout.columns, 3);
		assert.equal(layout.maxItems, HOME_UPCOMING_MOBILE_MAX_ITEMS);
		assert.equal(layout.row1Count, 3);
		assert.equal(layout.row2Count, 3);
		assert.equal(layout.row3Count, 3);
	});

	it('fills partial mobile rows when fewer than nine titles are available', () => {
		const layout = computeHomeUpcomingLayout(390, 10, 5, bounds);
		assert.equal(layout.maxItems, 5);
		assert.equal(layout.row1Count, 3);
		assert.equal(layout.row2Count, 2);
		assert.equal(layout.row3Count, 0);
	});
});

describe('splitHomeUpcomingRows', () => {
	it('splits rows using the computed counts', () => {
		const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
		const [row1, row2, row3] = splitHomeUpcomingRows(items, 3, 3, 3);
		assert.deepEqual(row1, ['a', 'b', 'c']);
		assert.deepEqual(row2, ['d', 'e', 'f']);
		assert.deepEqual(row3, ['g', 'h', 'i']);
	});
});
