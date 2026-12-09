export type TmdbImageSize = 'w185' | 'w342' | 'w500' | 'w780' | 'h632';

export function tmdbImageUrl(path: string | null | undefined, size: TmdbImageSize = 'w185'): string | null {
	const normalized = tmdbPathFromUrl(path) ?? path;
	if (!normalized || !normalized.startsWith('/')) {
		return null;
	}
	return `https://image.tmdb.org/t/p/${size}${normalized}`;
}

export function tmdbPathFromUrl(url: string | null | undefined): string | null {
	if (!url) {
		return null;
	}
	if (url.startsWith('/') && !url.includes('://')) {
		const path = url.split('?')[0] ?? '';
		return /^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(path) ? path : null;
	}
	try {
		const parsed = new URL(url);
		if (parsed.hostname !== 'image.tmdb.org') {
			return null;
		}
		const match = parsed.pathname.match(/\/t\/p\/[^/]+(\/.+)$/);
		const path = match?.[1];
		return path && path.startsWith('/') ? path : null;
	} catch {
		return null;
	}
}
