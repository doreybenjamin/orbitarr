import { asFiniteNumber, asPositiveInteger, asRecord, asString } from '../parse';
import { parseKnownForTitles } from '../talent/known-for';
import type {
	TmdbMovieSearchResult,
	TmdbMultiSearchResult,
	TmdbPersonSearchResult,
	TmdbTvSearchResult,
} from '../tmdb/client';
import { yearFromDate } from '../format';
import type { MediaSearchHit, SearchHit, TalentSearchHit } from './types';

function posterPath(value: string | null | undefined): string | null {
	const path = asString(value);
	return path?.startsWith('/') ? path : null;
}

export function parseTalentSearchHit(
	item: TmdbPersonSearchResult,
	followed: boolean,
): TalentSearchHit | null {
	const tmdbId = asPositiveInteger(item.id);
	const name = asString(item.name);
	if (!tmdbId || !name) {
		return null;
	}
	return {
		kind: 'talent',
		tmdbId,
		name,
		knownForDepartment: asString(item.known_for_department),
		knownForTitles: parseKnownForTitles(item.known_for),
		profilePath: posterPath(item.profile_path),
		followed,
	};
}

export function parseMovieSearchHit(item: TmdbMovieSearchResult): MediaSearchHit | null {
	const tmdbId = asPositiveInteger(item.id);
	const title = asString(item.title);
	if (!tmdbId || !title) {
		return null;
	}
	const originalTitle = asString(item.original_title);
	return {
		kind: 'movie',
		tmdbId,
		title,
		originalTitle: originalTitle && originalTitle !== title ? originalTitle : null,
		year: yearFromDate(asString(item.release_date)) || null,
		posterPath: posterPath(item.poster_path),
		voteAverage: asFiniteNumber(item.vote_average),
	};
}

export function parseSeriesSearchHit(item: TmdbTvSearchResult): MediaSearchHit | null {
	const tmdbId = asPositiveInteger(item.id);
	const title = asString(item.name);
	if (!tmdbId || !title) {
		return null;
	}
	const originalTitle = asString(item.original_name);
	return {
		kind: 'series',
		tmdbId,
		title,
		originalTitle: originalTitle && originalTitle !== title ? originalTitle : null,
		year: yearFromDate(asString(item.first_air_date)) || null,
		posterPath: posterPath(item.poster_path),
		voteAverage: asFiniteNumber(item.vote_average),
	};
}

export function parseMultiSearchHit(
	item: TmdbMultiSearchResult,
	followedTalentIds: ReadonlySet<number>,
): SearchHit | null {
	const mediaType = asString(item.media_type);
	if (mediaType === 'person') {
		return parseTalentSearchHit(
			{
				id: item.id,
				name: item.name ?? '',
				known_for_department: item.known_for_department,
				profile_path: item.profile_path,
				known_for: item.known_for,
			},
			followedTalentIds.has(item.id),
		);
	}
	if (mediaType === 'movie') {
		return parseMovieSearchHit({
			id: item.id,
			title: item.title,
			original_title: item.original_title,
			poster_path: item.poster_path,
			release_date: item.release_date,
			vote_average: item.vote_average,
		});
	}
	if (mediaType === 'tv') {
		return parseSeriesSearchHit({
			id: item.id,
			name: item.name,
			original_name: item.original_name,
			poster_path: item.poster_path,
			first_air_date: item.first_air_date,
			vote_average: item.vote_average,
		});
	}
	return null;
}

export function parseMultiSearchResults(
	payload: { results?: unknown[] } | null | undefined,
	followedTalentIds: ReadonlySet<number>,
): SearchHit[] {
	const hits: SearchHit[] = [];
	for (const raw of payload?.results ?? []) {
		const row = asRecord(raw);
		if (!row) continue;
		const hit = parseMultiSearchHit(row as TmdbMultiSearchResult, followedTalentIds);
		if (hit) hits.push(hit);
	}
	return hits;
}
