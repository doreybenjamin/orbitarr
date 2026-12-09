import { asRecord, asString } from '../parse';

export function parseKnownForTitles(items: unknown, limit = 3): string[] {
	if (!Array.isArray(items)) {
		return [];
	}
	const titles: string[] = [];
	for (const item of items) {
		const row = asRecord(item);
		if (!row) {
			continue;
		}
		const title = asString(row.title) ?? asString(row.name);
		if (!title || titles.includes(title)) {
			continue;
		}
		titles.push(title);
		if (titles.length >= limit) {
			break;
		}
	}
	return titles;
}
