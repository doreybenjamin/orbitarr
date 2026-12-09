export function asRecord(value: unknown): Record<string, unknown> | null {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return null;
	}
	return value as Record<string, unknown>;
}

export function asInteger(value: unknown): number | null {
	return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

export function asNonNegativeInteger(value: unknown): number | null {
	const n = asInteger(value);
	return n !== null && n >= 0 ? n : null;
}

export function asPositiveInteger(value: unknown): number | null {
	const n = asInteger(value);
	return n !== null && n > 0 ? n : null;
}

export function asFiniteNumber(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function asString(value: unknown): string | null {
	return typeof value === 'string' && value.length > 0 ? value : null;
}

export function asBoolean(value: unknown): boolean | null {
	return typeof value === 'boolean' ? value : null;
}

export function asStringArray(value: unknown): string[] | null {
	if (!Array.isArray(value)) {
		return null;
	}
	const items = value.filter((item): item is string => typeof item === 'string');
	return items.length === value.length ? items : null;
}

export function isUuid(value: string): boolean {
	return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function chunk<T>(items: T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) {
		out.push(items.slice(i, i + size));
	}
	return out;
}
