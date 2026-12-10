/** Used when none was chosen: ORBITARR_AUTH_PASSWORD alone, or a password saved before usernames existed. */
export const DEFAULT_USERNAME = 'admin';
export const MAX_USERNAME_LENGTH = 64;

export function normalizeUsername(value: unknown): string | null {
	const username = typeof value === 'string' ? value.trim() : '';
	return username.length > 0 && username.length <= MAX_USERNAME_LENGTH ? username : null;
}

/** Ignores case and outer spaces: phone keyboards add both. */
export function isSameUsername(given: string, expected: string): boolean {
	return given.trim().toLowerCase() === expected.toLowerCase();
}
