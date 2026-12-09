import { asInteger, asPositiveInteger, asRecord, asString } from '../parse';
import { tmdbPathFromUrl } from '../tmdb/images';

export type ParsedArrTitle = {
	externalId: number;
	tmdbId: number | null;
	tvdbId: number | null;
	imdbId: string | null;
	title: string;
	overview: string | null;
	posterPath: string | null;
	backdropPath: string | null;
	releaseDate: string | null;
	firstAirDate: string | null;
	year: number | null;
	qualityProfileId: number | null;
	tags: number[];
	monitored: boolean;
	status: string | null;
	hasFile: boolean;
	qualityName: string | null;
	episodeFileCount: number;
};

function imdbId(value: unknown): string | null {
	const raw = asString(value);
	if (!raw || !/^tt\d{5,}$/i.test(raw)) {
		return null;
	}
	return raw;
}

function yearValue(value: unknown): number | null {
	const year = asInteger(value);
	if (year === null || year < 1870 || year > 2100) {
		return null;
	}
	return year;
}

function dateValue(value: unknown): string | null {
	const raw = asString(value);
	if (!raw) {
		return null;
	}
	const day = raw.slice(0, 10);
	return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

function tagIds(value: unknown): number[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value
		.map((item) => asInteger(item))
		.filter((item): item is number => item !== null && item >= 0);
}

export function posterPathFromArrImages(images: unknown): string | null {
	if (!Array.isArray(images)) {
		return null;
	}
	let fallback: string | null = null;
	for (const image of images) {
		const row = asRecord(image);
		if (!row) {
			continue;
		}
		const path = tmdbPathFromUrl(asString(row.remoteUrl) ?? asString(row.url));
		if (!path) {
			continue;
		}
		const cover = (asString(row.coverType) ?? '').toLowerCase();
		if (cover === 'poster') {
			return path;
		}
		if (!fallback && (cover === 'fanart' || cover === 'banner' || cover === '')) {
			fallback = path;
		}
	}
	return fallback;
}

export function hasTmdbId(item: ParsedArrTitle): item is ParsedArrTitle & { tmdbId: number } {
	return item.tmdbId !== null;
}

export function backdropPathFromArrImages(images: unknown): string | null {
	if (!Array.isArray(images)) {
		return null;
	}
	for (const image of images) {
		const row = asRecord(image);
		if (!row) {
			continue;
		}
		const cover = (asString(row.coverType) ?? '').toLowerCase();
		if (cover !== 'fanart' && cover !== 'background') {
			continue;
		}
		const path = tmdbPathFromUrl(asString(row.remoteUrl) ?? asString(row.url));
		if (path) {
			return path;
		}
	}
	return null;
}

export function parseArrMovie(raw: unknown): ParsedArrTitle | null {
	const row = asRecord(raw);
	if (!row) {
		return null;
	}
	const externalId = asPositiveInteger(row.id);
	const title = asString(row.title);
	if (!externalId || !title) {
		return null;
	}
	const year = yearValue(row.year);
	const quality = asRecord(asRecord(asRecord(row.movieFile)?.quality)?.quality);
	return {
		externalId,
		tmdbId: asPositiveInteger(row.tmdbId),
		tvdbId: null,
		imdbId: imdbId(row.imdbId),
		title,
		overview: asString(row.overview),
		posterPath: posterPathFromArrImages(row.images) ?? tmdbPathFromUrl(asString(row.remotePoster)),
		backdropPath: backdropPathFromArrImages(row.images),
		releaseDate: dateValue(row.inCinemas) ?? dateValue(row.digitalRelease) ?? (year ? `${year}-01-01` : null),
		firstAirDate: null,
		year,
		qualityProfileId: asPositiveInteger(row.qualityProfileId),
		tags: tagIds(row.tags),
		monitored: row.monitored !== false,
		status: asString(row.status),
		hasFile: row.hasFile === true,
		qualityName: asString(quality?.name),
		episodeFileCount: 0,
	};
}

export function parseArrSeries(raw: unknown): ParsedArrTitle | null {
	const row = asRecord(raw);
	if (!row) {
		return null;
	}
	const externalId = asPositiveInteger(row.id);
	const title = asString(row.title);
	if (!externalId || !title) {
		return null;
	}
	const year = yearValue(row.year);
	const stats = asRecord(row.statistics);
	const episodeFileCount = asInteger(stats?.episodeFileCount) ?? 0;
	return {
		externalId,
		tmdbId: asPositiveInteger(row.tmdbId),
		tvdbId: asPositiveInteger(row.tvdbId),
		imdbId: imdbId(row.imdbId),
		title,
		overview: asString(row.overview),
		posterPath: posterPathFromArrImages(row.images) ?? tmdbPathFromUrl(asString(row.remotePoster)),
		backdropPath: backdropPathFromArrImages(row.images),
		releaseDate: null,
		firstAirDate: dateValue(row.firstAired) ?? (year ? `${year}-01-01` : null),
		year,
		qualityProfileId: asPositiveInteger(row.qualityProfileId),
		tags: tagIds(row.tags),
		monitored: row.monitored !== false,
		status: asString(row.status),
		hasFile: episodeFileCount > 0,
		qualityName: null,
		episodeFileCount,
	};
}
