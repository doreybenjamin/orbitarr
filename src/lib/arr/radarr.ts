import { arrFetch } from './http';

export type RadarrSystemStatus = {
	version?: string;
	appName?: string;
	instanceName?: string;
};

export type RadarrQualityProfile = {
	id: number;
	name: string;
};

export type RadarrTag = {
	id: number;
	label: string;
};

export type RadarrRootFolder = {
	id: number;
	path: string;
	accessible?: boolean;
};

export type RadarrMovie = {
	id: number;
	title: string;
	tmdbId: number;
	year?: number;
	qualityProfileId?: number;
	rootFolderPath?: string;
	tags?: number[];
	monitored?: boolean;
	hasFile?: boolean;
	status?: string;
	addOptions?: {
		searchForMovie?: boolean;
	};
	movieFile?: {
		quality?: {
			quality?: {
				name?: string;
			};
		};
	};
};

export function createRadarrClient(baseUrl: string, apiKey: string) {
	return {
		getSystemStatus() {
			return arrFetch<RadarrSystemStatus>(baseUrl, apiKey, '/api/v3/system/status');
		},
		listQualityProfiles() {
			return arrFetch<RadarrQualityProfile[]>(baseUrl, apiKey, '/api/v3/qualityprofile');
		},
		listTags() {
			return arrFetch<RadarrTag[]>(baseUrl, apiKey, '/api/v3/tag');
		},
		listRootFolders() {
			return arrFetch<RadarrRootFolder[]>(baseUrl, apiKey, '/api/v3/rootfolder');
		},
		listMovies(tmdbId?: number) {
			const query = tmdbId ? `?tmdbId=${tmdbId}` : '';
			return arrFetch<RadarrMovie[]>(baseUrl, apiKey, `/api/v3/movie${query}`);
		},
		getMovie(id: number) {
			return arrFetch<RadarrMovie>(baseUrl, apiKey, `/api/v3/movie/${id}`);
		},
		lookupByTmdbId(tmdbId: number) {
			return arrFetch<RadarrMovie | RadarrMovie[]>(
				baseUrl,
				apiKey,
				`/api/v3/movie/lookup/tmdb?tmdbId=${tmdbId}`,
			).then((result) => (Array.isArray(result) ? result[0] : result));
		},
		addMovie(movie: RadarrMovie) {
			return arrFetch<RadarrMovie>(baseUrl, apiKey, '/api/v3/movie', {
				method: 'POST',
				body: JSON.stringify(movie),
			});
		},
		updateMovie(id: number, movie: RadarrMovie) {
			return arrFetch<RadarrMovie>(baseUrl, apiKey, `/api/v3/movie/${id}`, {
				method: 'PUT',
				body: JSON.stringify(movie),
			});
		},
	};
}
