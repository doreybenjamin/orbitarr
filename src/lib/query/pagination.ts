export const PAGE_SIZE = 40;

export function parsePage(value: string | null): number {
	const n = Number(value ?? '1');
	return Number.isInteger(n) && n > 0 ? n : 1;
}

export function offsetForPage(page: number, pageSize = PAGE_SIZE): number {
	return (Math.max(1, page) - 1) * pageSize;
}

export function paginateList<T>(rows: T[], page: number, pageSize = PAGE_SIZE) {
	const total = rows.length;
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const safePage = Math.min(Math.max(1, page), totalPages);
	const offset = (safePage - 1) * pageSize;
	return {
		rows: rows.slice(offset, offset + pageSize),
		total,
		totalPages,
		page: safePage,
		hasMore: safePage < totalPages,
	};
}
