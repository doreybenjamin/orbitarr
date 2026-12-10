/**
 * Everything but built assets depends on who is signed in and on what was just changed, so the
 * browser must not reuse it. A missing asset is not cached either: a 404 during an update would
 * otherwise stay for a year and leave pages unstyled.
 */
export function cacheControlFor(path: string, status: number): string {
	if (!path.startsWith('/_astro') && !path.startsWith('/favicon')) {
		return 'private, no-store';
	}
	return status === 200 ? 'public, max-age=31536000, immutable' : 'no-store';
}
