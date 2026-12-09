export type HomeUpcomingLayout = {
	columns: number;
	row1Count: number;
	row2Count: number;
	row3Count: number;
	cardWidthPx: number;
	artHeightPx: number;
	maxItems: number;
};

/** Matches global.css mobile breakpoint (max-width: 639px). */
export const HOME_UPCOMING_MOBILE_BREAKPOINT = 640;
export const HOME_UPCOMING_MOBILE_COLUMNS = 3;
export const HOME_UPCOMING_MOBILE_MAX_ROWS = 3;
export const HOME_UPCOMING_MOBILE_MAX_ITEMS =
	HOME_UPCOMING_MOBILE_COLUMNS * HOME_UPCOMING_MOBILE_MAX_ROWS;

/** Column grid shared by every home upcoming section at a given width. */
export function computeHomeUpcomingColumnGrid(
	width: number,
	gapPx: number,
	options: { minCardPx: number; maxCardPx: number },
): Pick<HomeUpcomingLayout, 'columns' | 'cardWidthPx' | 'artHeightPx'> {
	if (width <= 0) {
		return {
			columns: 1,
			cardWidthPx: options.minCardPx,
			artHeightPx: options.minCardPx * 1.5,
		};
	}

	if (width < HOME_UPCOMING_MOBILE_BREAKPOINT) {
		const columns = HOME_UPCOMING_MOBILE_COLUMNS;
		const cardWidthPx = (width - (columns - 1) * gapPx) / columns;
		return {
			columns,
			cardWidthPx: Math.max(0, cardWidthPx),
			artHeightPx: cardWidthPx * 1.5,
		};
	}

	const { minCardPx, maxCardPx } = options;
	const columns = Math.max(1, Math.floor((width + gapPx) / (maxCardPx + gapPx)));
	const cardWidthPx = Math.max(
		minCardPx,
		Math.min(maxCardPx, (width - (columns - 1) * gapPx) / columns),
	);

	return {
		columns,
		cardWidthPx,
		artHeightPx: cardWidthPx * 1.5,
	};
}

function splitRowCounts(columns: number, maxItems: number, maxRows: number): number[] {
	const counts: number[] = [];
	let remaining = maxItems;
	for (let row = 0; row < maxRows && remaining > 0; row += 1) {
		const count = Math.min(columns, remaining);
		counts.push(count);
		remaining -= count;
	}
	return counts;
}

export function computeHomeUpcomingLayout(
	width: number,
	gapPx: number,
	itemCount: number,
	options: { minCardPx: number; maxCardPx: number },
): HomeUpcomingLayout {
	if (width <= 0 || itemCount <= 0) {
		return {
			columns: 1,
			row1Count: 0,
			row2Count: 0,
			row3Count: 0,
			cardWidthPx: options.minCardPx,
			artHeightPx: options.minCardPx * 1.5,
			maxItems: 0,
		};
	}

	const grid = computeHomeUpcomingColumnGrid(width, gapPx, options);
	const isMobile = width < HOME_UPCOMING_MOBILE_BREAKPOINT;
	const maxItems = isMobile
		? Math.min(itemCount, HOME_UPCOMING_MOBILE_MAX_ITEMS)
		: Math.min(itemCount, grid.columns * 2);
	const maxRows = isMobile ? HOME_UPCOMING_MOBILE_MAX_ROWS : 2;
	const rowCounts = splitRowCounts(grid.columns, maxItems, maxRows);

	return {
		columns: grid.columns,
		row1Count: rowCounts[0] ?? 0,
		row2Count: rowCounts[1] ?? 0,
		row3Count: rowCounts[2] ?? 0,
		cardWidthPx: grid.cardWidthPx,
		artHeightPx: grid.artHeightPx,
		maxItems,
	};
}

export function splitHomeUpcomingRows<T>(
	items: T[],
	row1Count: number,
	row2Count: number,
	row3Count = 0,
): [T[], T[], T[]] {
	const row1 = items.slice(0, row1Count);
	const row2 = items.slice(row1Count, row1Count + row2Count);
	const row3 = items.slice(row1Count + row2Count, row1Count + row2Count + row3Count);
	return [row1, row2, row3];
}
