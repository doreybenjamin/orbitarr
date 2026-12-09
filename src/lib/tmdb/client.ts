import { resolveTmdbAuth } from '../settings/service-credentials';
import { activeTmdbLanguage } from '../settings/tmdb-language';
import { logger } from '../server/logger';

const TMDB_BASE = 'https://api.themoviedb.org';
const MIN_INTERVAL_MS = 50;
/** Hard ceiling per TMDb request so SSR cannot hang. */
const TMDB_FETCH_TIMEOUT_MS = 8_000;
const TMDB_MAX_429_ATTEMPTS = 2;
const TMDB_MAX_RETRY_AFTER_MS = 5_000;

let nextAllowedAt = 0;

export class TmdbError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly retryAfterMs?: number,
	) {
		super(message);
		this.name = 'TmdbError';
	}
}

type TmdbAuth = { bearer: string } | { apiKey: string };

async function requireAuth(): Promise<TmdbAuth> {
	const auth = await resolveTmdbAuth();
	if (!auth) {
		throw new TmdbError('TMDB_ACCESS_TOKEN or TMDB_API_KEY is not configured', 500);
	}
	return auth;
}

async function waitForSlot(): Promise<void> {
	const now = Date.now();
	if (now < nextAllowedAt) {
		await new Promise((resolve) => setTimeout(resolve, nextAllowedAt - now));
	}
	nextAllowedAt = Date.now() + MIN_INTERVAL_MS;
}

async function tmdbFetch<T>(path: string, search: Record<string, string | undefined> = {}, attempt = 0): Promise<T> {
	await waitForSlot();
	const auth = await requireAuth();
	const url = new URL(path, TMDB_BASE);
	if ('apiKey' in auth) url.searchParams.set('api_key', auth.apiKey);
	url.searchParams.set('language', await activeTmdbLanguage());
	for (const [key, value] of Object.entries(search)) {
		if (value) {
			url.searchParams.set(key, value);
		}
	}

	let response: Response;
	try {
		response = await fetch(url, {
			headers: {
				...('bearer' in auth ? { Authorization: `Bearer ${auth.bearer}` } : {}),
				Accept: 'application/json',
			},
			signal: AbortSignal.timeout(TMDB_FETCH_TIMEOUT_MS),
		});
	} catch (error) {
		if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
			throw new TmdbError(`TMDb request timed out after ${TMDB_FETCH_TIMEOUT_MS}ms`, 504);
		}
		throw error;
	}

	if (response.status === 429) {
		const retryAfterHeader = response.headers.get('retry-after');
		const retryAfterMs = Math.min(
			TMDB_MAX_RETRY_AFTER_MS,
			retryAfterHeader ? Number(retryAfterHeader) * 1000 : 1000 * 2 ** attempt,
		);
		logger.warn({ status: 429, retryAfterMs, path }, 'TMDb rate limited');
		if (attempt >= TMDB_MAX_429_ATTEMPTS) {
			throw new TmdbError('TMDb rate limited', 429, retryAfterMs);
		}
		await new Promise((resolve) => setTimeout(resolve, retryAfterMs));
		return tmdbFetch<T>(path, search, attempt + 1);
	}

	if (!response.ok) {
		throw new TmdbError(`TMDb request failed (${response.status})`, response.status);
	}

	return (await response.json()) as T;
}

export type TmdbSearchPage<T> = {
	page: number;
	total_pages: number;
	total_results: number;
	results: T[];
};

export type TmdbMultiSearchResult = {
	id: number;
	media_type?: 'person' | 'movie' | 'tv';
	name?: string;
	title?: string;
	original_name?: string;
	original_title?: string;
	known_for_department?: string;
	profile_path?: string | null;
	poster_path?: string | null;
	release_date?: string;
	first_air_date?: string;
	vote_average?: number;
	known_for?: Array<Record<string, unknown>>;
};

export type TmdbMovieSearchResult = {
	id: number;
	title?: string;
	original_title?: string;
	poster_path?: string | null;
	release_date?: string;
	vote_average?: number;
};

export type TmdbTvSearchResult = {
	id: number;
	name?: string;
	original_name?: string;
	poster_path?: string | null;
	first_air_date?: string;
	vote_average?: number;
};

export type TmdbPersonSearchResult = {
	id: number;
	name: string;
	known_for_department?: string;
	profile_path?: string | null;
	popularity?: number;
	known_for?: Array<Record<string, unknown>>;
};

export type TmdbPerson = {
	id: number;
	name: string;
	biography?: string;
	profile_path?: string | null;
	known_for_department?: string;
	birthday?: string | null;
	deathday?: string | null;
	place_of_birth?: string | null;
};

export type TmdbMovie = {
	id: number;
	title: string;
	original_title?: string;
	overview?: string;
	poster_path?: string | null;
	backdrop_path?: string | null;
	release_date?: string;
	runtime?: number | null;
	imdb_id?: string | null;
	status?: string;
	origin_country?: string[];
	genres?: Array<{ id?: number; name?: string }>;
	vote_average?: number;
};

export type TmdbTv = {
	id: number;
	name: string;
	original_name?: string;
	overview?: string;
	poster_path?: string | null;
	backdrop_path?: string | null;
	first_air_date?: string;
	status?: string;
	origin_country?: string[];
	episode_run_time?: number[];
	number_of_seasons?: number;
	number_of_episodes?: number;
	genres?: Array<{ id?: number; name?: string }>;
	created_by?: Array<Record<string, unknown>>;
	vote_average?: number;
};

export type TmdbCredits = {
	id?: number;
	cast?: Array<Record<string, unknown>>;
	crew?: Array<Record<string, unknown>>;
};

export type TmdbTvExternalIds = {
	id: number;
	imdb_id?: string | null;
	tvdb_id?: number | null;
};

export const tmdb = {
	async isConfigured(): Promise<boolean> {
		return (await resolveTmdbAuth()) !== null;
	},

	searchPerson(query: string, page = 1) {
		return tmdbFetch<TmdbSearchPage<TmdbPersonSearchResult>>('/3/search/person', {
			query,
			page: String(page),
			include_adult: 'false',
		});
	},

	searchMovie(query: string, page = 1) {
		return tmdbFetch<TmdbSearchPage<TmdbMovieSearchResult>>('/3/search/movie', {
			query,
			page: String(page),
			include_adult: 'false',
		});
	},

	searchTv(query: string, page = 1) {
		return tmdbFetch<TmdbSearchPage<TmdbTvSearchResult>>('/3/search/tv', {
			query,
			page: String(page),
			include_adult: 'false',
		});
	},

	searchMulti(query: string, page = 1) {
		return tmdbFetch<TmdbSearchPage<TmdbMultiSearchResult>>('/3/search/multi', {
			query,
			page: String(page),
			include_adult: 'false',
		});
	},

	personDetails(personId: number, append?: string) {
		return tmdbFetch<TmdbPerson>(`/3/person/${personId}`, {
			append_to_response: append,
		});
	},

	personCombinedCredits(personId: number) {
		return tmdbFetch<{
			cast: Array<Record<string, unknown>>;
			crew: Array<Record<string, unknown>>;
		}>(`/3/person/${personId}/combined_credits`);
	},

	movieDetails(movieId: number, append?: string) {
		return tmdbFetch<TmdbMovie>(`/3/movie/${movieId}`, {
			append_to_response: append,
		});
	},

	tvDetails(seriesId: number, append?: string) {
		return tmdbFetch<TmdbTv>(`/3/tv/${seriesId}`, {
			append_to_response: append,
		});
	},

	tvExternalIds(seriesId: number) {
		return tmdbFetch<TmdbTvExternalIds>(`/3/tv/${seriesId}/external_ids`);
	},

	movieCredits(movieId: number) {
		return tmdbFetch<TmdbCredits>(`/3/movie/${movieId}/credits`);
	},

	tvCredits(seriesId: number) {
		return tmdbFetch<TmdbCredits>(`/3/tv/${seriesId}/credits`);
	},

	trending(kind: 'movie' | 'tv', window: 'day' | 'week' = 'week', page = 1) {
		return tmdbFetch<{ results?: unknown[] }>(`/3/trending/${kind}/${window}`, {
			page: String(page),
		});
	},

	findByExternalId(externalId: string, source: 'tvdb_id' | 'imdb_id') {
		return tmdbFetch<{
			movie_results?: Array<Record<string, unknown>>;
			tv_results?: Array<Record<string, unknown>>;
		}>(`/3/find/${encodeURIComponent(externalId)}`, {
			external_source: source,
		});
	},
};
