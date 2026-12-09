import { upsertMediaStubs } from './store';
import { parseOriginCountries } from '../catalog/countries';
import { asFiniteNumber, asString } from '../parse';
import { tmdb } from '../tmdb/client';

export class MediaPrepareError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'MediaPrepareError';
	}
}

export async function prepareMediaPage(type: 'movie' | 'series', tmdbId: number): Promise<string> {
	if (type === 'movie') {
		const details = await tmdb.movieDetails(tmdbId);
		if (details.id !== tmdbId) {
			throw new MediaPrepareError('TMDb returned a different movie');
		}
		const title = asString(details.title);
		if (!title) {
			throw new MediaPrepareError('TMDb movie is missing a title');
		}
		await upsertMediaStubs([
			{
				type: 'movie',
				tmdbId,
				title,
				originalTitle: asString(details.original_title),
				overview: asString(details.overview),
				posterPath: asString(details.poster_path)?.startsWith('/') ? asString(details.poster_path) : null,
				backdropPath: asString(details.backdrop_path)?.startsWith('/') ? asString(details.backdrop_path) : null,
				releaseDate: asString(details.release_date),
				imdbId: asString(details.imdb_id),
				status: asString(details.status),
				runtime: details.runtime ?? null,
				voteAverage: asFiniteNumber(details.vote_average),
				originCountries: parseOriginCountries(details.origin_country),
			},
		]);
	} else {
		const [details, ids] = await Promise.all([tmdb.tvDetails(tmdbId), tmdb.tvExternalIds(tmdbId)]);
		if (details.id !== tmdbId) {
			throw new MediaPrepareError('TMDb returned a different series');
		}
		const title = asString(details.name);
		if (!title) {
			throw new MediaPrepareError('TMDb series is missing a title');
		}
		await upsertMediaStubs([
			{
				type: 'series',
				tmdbId,
				title,
				originalTitle: asString(details.original_name),
				overview: asString(details.overview),
				posterPath: asString(details.poster_path)?.startsWith('/') ? asString(details.poster_path) : null,
				backdropPath: asString(details.backdrop_path)?.startsWith('/') ? asString(details.backdrop_path) : null,
				firstAirDate: asString(details.first_air_date),
				imdbId: asString(ids.imdb_id),
				tvdbId: ids.tvdb_id ?? null,
				status: asString(details.status),
				runtime: details.episode_run_time?.[0] ?? null,
				voteAverage: asFiniteNumber(details.vote_average),
				originCountries: parseOriginCountries(details.origin_country),
			},
		]);
	}

	return type === 'movie' ? `/movies/${tmdbId}` : `/series/${tmdbId}`;
}
