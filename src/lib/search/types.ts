export type SearchScope = 'all' | 'talent' | 'movie' | 'series';

export type TalentSearchHit = {
	kind: 'talent';
	tmdbId: number;
	name: string;
	knownForDepartment: string | null;
	knownForTitles: string[];
	profilePath: string | null;
	followed: boolean;
};

export type MediaSearchHit = {
	kind: 'movie' | 'series';
	tmdbId: number;
	title: string;
	originalTitle: string | null;
	year: string | null;
	posterPath: string | null;
	voteAverage: number | null;
};

export type SearchHit = TalentSearchHit | MediaSearchHit;

export type SearchResponse = {
	results: SearchHit[];
	page: number;
	totalPages: number;
	totalResults: number;
	hasMore: boolean;
};
