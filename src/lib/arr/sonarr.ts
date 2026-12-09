import { arrFetch } from './http';

export type SonarrSystemStatus = {
	version?: string;
	appName?: string;
	instanceName?: string;
};

export type SonarrQualityProfile = {
	id: number;
	name: string;
};

export type SonarrTag = {
	id: number;
	label: string;
};

export type SonarrRootFolder = {
	id: number;
	path: string;
	accessible?: boolean;
};

export type SonarrSeries = {
	id: number;
	title: string;
	tvdbId: number;
	tmdbId?: number;
	qualityProfileId?: number;
	rootFolderPath?: string;
	tags?: number[];
	monitored?: boolean;
	status?: string;
	seasonFolder?: boolean;
	seriesType?: string;
	languageProfileId?: number;
	seasons?: unknown;
	addOptions?: {
		searchForMissingEpisodes?: boolean;
		searchForCutoffUnmetEpisodes?: boolean;
	};
	statistics?: {
		episodeFileCount?: number;
		episodeCount?: number;
		percentOfEpisodes?: number;
	};
};

export function createSonarrClient(baseUrl: string, apiKey: string) {
	return {
		getSystemStatus() {
			return arrFetch<SonarrSystemStatus>(baseUrl, apiKey, '/api/v3/system/status');
		},
		listQualityProfiles() {
			return arrFetch<SonarrQualityProfile[]>(baseUrl, apiKey, '/api/v3/qualityprofile');
		},
		listTags() {
			return arrFetch<SonarrTag[]>(baseUrl, apiKey, '/api/v3/tag');
		},
		listRootFolders() {
			return arrFetch<SonarrRootFolder[]>(baseUrl, apiKey, '/api/v3/rootfolder');
		},
		listSeries(tvdbId?: number) {
			const query = tvdbId ? `?tvdbId=${tvdbId}` : '';
			return arrFetch<SonarrSeries[]>(baseUrl, apiKey, `/api/v3/series${query}`);
		},
		getSeries(id: number) {
			return arrFetch<SonarrSeries>(baseUrl, apiKey, `/api/v3/series/${id}`);
		},
		lookup(term: string) {
			return arrFetch<SonarrSeries[]>(
				baseUrl,
				apiKey,
				`/api/v3/series/lookup?term=${encodeURIComponent(term)}`,
			);
		},
		addSeries(series: SonarrSeries) {
			return arrFetch<SonarrSeries>(baseUrl, apiKey, '/api/v3/series', {
				method: 'POST',
				body: JSON.stringify(series),
			});
		},
		updateSeries(id: number, series: SonarrSeries) {
			return arrFetch<SonarrSeries>(baseUrl, apiKey, `/api/v3/series/${id}`, {
				method: 'PUT',
				body: JSON.stringify(series),
			});
		},
	};
}
