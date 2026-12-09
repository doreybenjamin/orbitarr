import { asPositiveInteger, asRecord, asString, asFiniteNumber } from '../parse';
import { roleFromCredit } from '../talent/roles';

export type ParsedCredit = {
	tmdbId: number;
	mediaType: 'movie' | 'series';
	title: string;
	originalTitle: string | null;
	overview: string | null;
	posterPath: string | null;
	backdropPath: string | null;
	releaseDate: string | null;
	firstAirDate: string | null;
	voteAverage: number | null;
	creditType: 'cast' | 'crew';
	department: string | null;
	job: string;
	character: string;
	order: number | null;
};

function parseMediaType(value: unknown): 'movie' | 'series' | null {
	if (value === 'movie') {
		return 'movie';
	}
	if (value === 'tv') {
		return 'series';
	}
	return null;
}

function parseCredit(raw: unknown, creditType: 'cast' | 'crew'): ParsedCredit | null {
	const row = asRecord(raw);
	if (!row) {
		return null;
	}
	const tmdbId = asPositiveInteger(row.id);
	const mediaType = parseMediaType(row.media_type);
	const title = asString(row.title) ?? asString(row.name);
	if (!tmdbId || !mediaType || !title) {
		return null;
	}

	const order = asPositiveInteger(row.order);
	const posterPath = asString(row.poster_path);
	const backdropPath = asString(row.backdrop_path);
	return {
		tmdbId,
		mediaType,
		title,
		originalTitle: asString(row.original_title) ?? asString(row.original_name),
		overview: asString(row.overview),
		posterPath: posterPath?.startsWith('/') ? posterPath : null,
		backdropPath: backdropPath?.startsWith('/') ? backdropPath : null,
		releaseDate: asString(row.release_date),
		firstAirDate: asString(row.first_air_date),
		voteAverage: asFiniteNumber(row.vote_average),
		creditType,
		department: asString(row.department),
		job: asString(row.job) ?? '',
		character: asString(row.character) ?? '',
		order: order ?? (typeof row.order === 'number' && row.order === 0 ? 0 : null),
	};
}

export function parseCombinedCredits(payload: {
	cast?: Array<Record<string, unknown>>;
	crew?: Array<Record<string, unknown>>;
}): ParsedCredit[] {
	const credits: ParsedCredit[] = [];
	for (const item of payload.cast ?? []) {
		const parsed = parseCredit(item, 'cast');
		if (parsed) {
			credits.push(parsed);
		}
	}
	for (const item of payload.crew ?? []) {
		const parsed = parseCredit(item, 'crew');
		if (parsed) {
			credits.push(parsed);
		}
	}
	return credits;
}

export type TitlePersonCredit = {
	tmdbId: number;
	name: string;
	profilePath: string | null;
	creditType: 'cast' | 'crew';
	department: string | null;
	job: string;
	character: string;
	order: number | null;
};

const KEY_CREW_ROLES = new Set(['director', 'cinematographer', 'writer', 'creator', 'composer', 'editor']);
const CAST_LIMIT = 80;
/** Per-role caps after directors/creators (always kept). Prevents editors/writers from crowding out réalisateur. */
const CREW_ROLE_LIMITS: Record<string, number> = {
	cinematographer: 4,
	writer: 8,
	composer: 4,
	editor: 8,
};

function parsePersonCredit(raw: unknown, creditType: 'cast' | 'crew'): TitlePersonCredit | null {
	const row = asRecord(raw);
	if (!row) {
		return null;
	}
	const tmdbId = asPositiveInteger(row.id);
	const name = asString(row.name);
	if (!tmdbId || !name) {
		return null;
	}
	const profilePath = asString(row.profile_path);
	const order = asPositiveInteger(row.order);
	return {
		tmdbId,
		name,
		profilePath: profilePath?.startsWith('/') ? profilePath : null,
		creditType,
		department: asString(row.department),
		job: creditType === 'cast' ? '' : (asString(row.job) ?? ''),
		character: creditType === 'cast' ? (asString(row.character) ?? '') : '',
		order: order ?? (typeof row.order === 'number' && row.order === 0 ? 0 : null),
	};
}

export function parseGenreNames(value: unknown): string[] {
	if (!Array.isArray(value)) {
		return [];
	}
	const names: string[] = [];
	for (const item of value) {
		const row = asRecord(item);
		const name = row ? asString(row.name) : asString(item);
		if (name && !names.includes(name)) {
			names.push(name);
		}
		if (names.length >= 12) {
			break;
		}
	}
	return names;
}

export function selectTitleCredits(
	payload: { cast?: Array<Record<string, unknown>>; crew?: Array<Record<string, unknown>> },
	createdBy: Array<Record<string, unknown>> = [],
): TitlePersonCredit[] {
	const cast: TitlePersonCredit[] = [];
	for (const item of payload.cast ?? []) {
		const parsed = parsePersonCredit(item, 'cast');
		if (parsed) {
			cast.push(parsed);
		}
		if (cast.length >= CAST_LIMIT) {
			break;
		}
	}

	const byRole = new Map<string, TitlePersonCredit[]>();
	const creatorRows = createdBy.map((row) => ({ ...row, job: 'Creator', department: 'Writing' }));
	for (const item of [...creatorRows, ...(payload.crew ?? [])]) {
		const parsed = parsePersonCredit(item, 'crew');
		if (!parsed) {
			continue;
		}
		const role = roleFromCredit(parsed.creditType, parsed.department, parsed.job);
		if (!KEY_CREW_ROLES.has(role)) {
			continue;
		}
		const bucket = byRole.get(role) ?? [];
		bucket.push(parsed);
		byRole.set(role, bucket);
	}

	const crew: TitlePersonCredit[] = [];
	for (const role of ['director', 'creator'] as const) {
		for (const credit of byRole.get(role) ?? []) {
			crew.push(credit);
		}
	}
	for (const [role, limit] of Object.entries(CREW_ROLE_LIMITS)) {
		for (const credit of (byRole.get(role) ?? []).slice(0, limit)) {
			crew.push(credit);
		}
	}

	const unique = new Map<string, TitlePersonCredit>();
	for (const credit of [...cast, ...crew]) {
		unique.set(`${credit.tmdbId}:${credit.creditType}:${credit.job}:${credit.character}`, credit);
	}
	return [...unique.values()];
}
