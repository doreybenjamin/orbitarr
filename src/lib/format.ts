import { countryFromPlaceOfBirth, countryLabel } from './catalog/countries';

export function mediaPath(type: 'movie' | 'series', tmdbId: number): string {
	return type === 'movie' ? `/movies/${tmdbId}` : `/series/${tmdbId}`;
}

export function yearFromDate(value: string | null | undefined): string {
	if (!value || value.length < 4) {
		return '';
	}
	return value.slice(0, 4);
}

export function mediaYear(item: {
	releaseDate: string | null;
	firstAirDate: string | null;
}): string {
	return yearFromDate(item.releaseDate ?? item.firstAirDate);
}

export function formatVoteAverage(value: number | null | undefined): string | null {
	if (value == null || !Number.isFinite(value) || value <= 0) {
		return null;
	}
	return `${value.toFixed(1)}/10`;
}

export function posterRatingLabel(media: { voteAverage?: number | null }): string | undefined {
	const label = formatVoteAverage(media.voteAverage);
	return label ?? undefined;
}

export function mediaCardMeta(
	item: {
		releaseDate: string | null;
		firstAirDate: string | null;
	},
	extra?: string | null,
): string {
	return [mediaYear(item), extra].filter(Boolean).join(' · ');
}

export function formatKnownForTitles(titles: string[], limit = 3): string | null {
	const unique = [...new Set(titles.map((title) => title.trim()).filter(Boolean))];
	if (unique.length === 0) {
		return null;
	}
	return unique.slice(0, limit).join(', ');
}

export function talentCardMeta(options: {
	department?: string | null;
	knownFor?: string[] | null;
	followed?: boolean;
}): string {
	const association =
		formatKnownForTitles(options.knownFor ?? []) ??
		options.department?.trim() ??
		'Talent';
	return options.followed ? `${association} · Following` : association;
}

export function suggestedTalentCardMeta(collabCount: number): string {
	if (!Number.isFinite(collabCount) || collabCount <= 0) {
		return 'Collaboration with people you follow';
	}
	return `${collabCount} title${collabCount === 1 ? '' : 's'} with people you follow`;
}

/** Meta ligne sous le nom sur les listes de talents (pays, puis métier). */
export function talentListCardMeta(talent: {
	placeOfBirth?: string | null;
	knownForDepartment?: string | null;
}): string {
	const countryCode = countryFromPlaceOfBirth(talent.placeOfBirth);
	return (
		(countryCode ? countryLabel(countryCode) : null) ??
		talent.knownForDepartment?.trim() ??
		'Talent'
	);
}

export function normalizeGenreList(value: unknown): string[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

const UPCOMING_STATUSES = new Set([
	'rumored',
	'planned',
	'in production',
	'post production',
	'upcoming',
]);

export function isUpcomingTitle(
	item: {
		releaseDate?: string | null;
		firstAirDate?: string | null;
		status?: string | null;
	},
	today = new Date().toISOString().slice(0, 10),
): boolean {
	const date = item.releaseDate ?? item.firstAirDate ?? null;
	if (date && date.length >= 10) {
		return date.slice(0, 10) > today;
	}
	return UPCOMING_STATUSES.has((item.status ?? '').toLowerCase());
}

export type ArrPresence = 'Present' | 'Prepared' | 'Missing' | 'Upcoming';

export function arrPresence(row: {
	hasFile: boolean | null;
	arrStatus?: string | null;
	releaseDate?: string | null;
	firstAirDate?: string | null;
	status?: string | null;
}): ArrPresence {
	if (row.hasFile) {
		return 'Present';
	}
	if (row.hasFile === false || row.arrStatus) {
		return 'Prepared';
	}
	if (isUpcomingTitle(row)) {
		return 'Upcoming';
	}
	return 'Missing';
}

export function catalogPresence(row: {
	hasFile: boolean | null;
	arrStatus: string | null;
	media: {
		releaseDate: string | null;
		firstAirDate: string | null;
		status: string | null;
	};
}): ArrPresence {
	return arrPresence({
		hasFile: row.hasFile,
		arrStatus: row.arrStatus,
		releaseDate: row.media.releaseDate,
		firstAirDate: row.media.firstAirDate,
		status: row.media.status,
	});
}

export function arrBadge(row: {
	hasFile: boolean | null;
	arrStatus: string | null;
	hidden?: boolean;
	media?: {
		releaseDate: string | null;
		firstAirDate: string | null;
		status: string | null;
	};
	releaseDate?: string | null;
	firstAirDate?: string | null;
	status?: string | null;
}): string | undefined {
	if (row.hidden) {
		return 'Hidden';
	}
	if (row.media) {
		return catalogPresence({
			hasFile: row.hasFile,
			arrStatus: row.arrStatus,
			media: row.media,
		});
	}
	return arrPresence(row);
}

const PRESENCE_LABELS: Record<string, string> = {
	Present: 'In library',
	Prepared: 'Prepared',
	Missing: 'Missing',
	Upcoming: 'Upcoming',
	Hidden: 'Hidden',
};

export function presenceLabel(value: string | null | undefined): string {
	if (!value) {
		return '';
	}
	return PRESENCE_LABELS[value] ?? value;
}

export function mediaIds(item: {
	tmdbId: number;
	imdbId: string | null;
	tvdbId: number | null;
}): string {
	const parts = [`TMDb ${item.tmdbId}`];
	if (item.imdbId) {
		parts.push(item.imdbId);
	}
	if (item.tvdbId) {
		parts.push(`TVDb ${item.tvdbId}`);
	}
	return parts.join(' · ');
}

export function seriesSummary(item: {
	seasonCount: number | null;
	episodeCount: number | null;
}): string | null {
	const parts: string[] = [];
	if (item.seasonCount != null && item.seasonCount > 0) {
		parts.push(`${item.seasonCount} season${item.seasonCount === 1 ? '' : 's'}`);
	}
	if (item.episodeCount != null && item.episodeCount > 0) {
		parts.push(`${item.episodeCount} episode${item.episodeCount === 1 ? '' : 's'}`);
	}
	return parts.length > 0 ? parts.join(' · ') : null;
}

/** Making-of / featurette titles that often look like the main film in a filmography. */
export function isCompanionTitle(title: string, character?: string | null): boolean {
	const t = title.trim().toLowerCase();
	const role = (character ?? '').trim().toLowerCase();
	const asSelf = role === 'self' || role.startsWith('self ') || role.startsWith('self-');
	if (/^made in\s+/.test(t)) return true;
	if (/\bmaking of\b/.test(t)) return true;
	if (/\bbehind the scenes\b/.test(t)) return true;
	if (/\ba disney\+ day special\b/.test(t)) return true;
	if (asSelf && /\b(assembled|portrait of an artist|special look|in search of)\b/.test(t)) {
		return true;
	}
	return false;
}

/** Extract the related main title from a companion title, if any. */
export function companionBaseTitle(title: string): string | null {
	const t = title.trim();
	const madeIn = t.match(/^Made in\s+(.+)$/i);
	if (madeIn?.[1]) return madeIn[1].trim();
	const makingOfTarget = t.match(/:\s*The Making of\s+['‘’]?(.+?)['‘’]?\s*$/i);
	if (makingOfTarget?.[1]) return makingOfTarget[1].trim();
	const dashMaking = t.match(/^.+\s[-–—]\s*The Making of\s+(.+)$/i);
	if (dashMaking?.[1]) return dashMaking[1].trim();
	const makingOfEpic = t.match(/^(.+?):\s*The Making of an Epic$/i);
	if (makingOfEpic?.[1]) return makingOfEpic[1].trim();
	const prefixMaking = t.match(/^(?:The\s+)?Making of\s+['‘’]?(.+?)['‘’]?\s*$/i);
	if (prefixMaking?.[1]) return prefixMaking[1].trim();
	return null;
}

function normalizeTitleKey(title: string): string {
	return title
		.trim()
		.toLowerCase()
		.replace(/['‘’"“”]/g, '')
		.replace(/\s+/g, ' ');
}

type PosterDedupeRow = {
	media: { title: string; posterPath: string | null; tmdbId: number };
	character?: string | null;
	job?: string | null;
};

function posterDedupeScore(row: PosterDedupeRow): number {
	let score = 0;
	if (!isCompanionTitle(row.media.title, row.character)) score += 10;
	const role = (row.character ?? '').trim().toLowerCase();
	if (role && role !== 'self' && !role.startsWith('self ') && !role.startsWith('self-')) {
		score += 5;
	}
	if (row.job) score += 1;
	score -= Math.min(row.media.title.length, 120) / 100;
	return score;
}

function collapseBySharedPoster<T extends PosterDedupeRow>(rows: T[]): T[] {
	const preferred = new Map<string, T>();
	for (const row of rows) {
		const path = row.media.posterPath;
		if (!path) continue;
		const current = preferred.get(path);
		if (!current || posterDedupeScore(row) > posterDedupeScore(current)) {
			preferred.set(path, row);
		}
	}
	const seen = new Set<string>();
	const out: T[] = [];
	for (const row of rows) {
		const path = row.media.posterPath;
		if (!path) {
			out.push(row);
			continue;
		}
		if (seen.has(path)) continue;
		seen.add(path);
		out.push(preferred.get(path) ?? row);
	}
	return out;
}

/**
 * Collapse filmography lookalikes:
 * - same TMDb poster path
 * - companion titles when the main title is also in the list (Made in Eddington + Eddington)
 */
export function collapseSharedPosterRows<T extends PosterDedupeRow>(rows: T[]): T[] {
	const byPoster = collapseBySharedPoster(rows);
	const titleKeys = new Set(byPoster.map((row) => normalizeTitleKey(row.media.title)));
	return byPoster.filter((row) => {
		const base = companionBaseTitle(row.media.title);
		if (!base) return true;
		if (!isCompanionTitle(row.media.title, row.character)) return true;
		return !titleKeys.has(normalizeTitleKey(base));
	});
}

export function extraFollowedTalents(count: number | undefined): number {
	return Math.max(0, (count ?? 1) - 1);
}

/** Talk shows / galas: more than this many followed talents on one title are hidden everywhere. */
export const MASS_GUEST_APPEARANCE_FOLLOWED_TALENT_LIMIT = 20;

export function isMassGuestAppearanceTitle(followedTalentCount: number | undefined): boolean {
	return (followedTalentCount ?? 0) > MASS_GUEST_APPEARANCE_FOLLOWED_TALENT_LIMIT;
}

export function excludeMassGuestAppearanceTitles<T extends { followedTalentCount?: number }>(rows: T[]): T[] {
	return rows.filter((row) => !isMassGuestAppearanceTitle(row.followedTalentCount));
}

export function posterTalentProps(row: {
	talentTmdbId?: number | null;
	talentName?: string | null;
	talentProfilePath?: string | null | undefined;
	followedTalentCount?: number;
}):
	| {
			talent: { tmdbId: number; name: string; profilePath: string | null | undefined };
			extraFollowedTalents: number;
	  }
	| undefined {
	if (row.talentTmdbId == null || !row.talentName) {
		return undefined;
	}
	return {
		talent: {
			tmdbId: row.talentTmdbId,
			name: row.talentName,
			profilePath: row.talentProfilePath,
		},
		extraFollowedTalents: extraFollowedTalents(row.followedTalentCount),
	};
}

type FollowedTalentCountRow = PosterDedupeRow & { followedTalentCount?: number };
export function mergeFollowedTalentCountsAfterCollapse<T extends FollowedTalentCountRow>(
	allRows: T[],
	collapsed: T[],
): T[] {
	const countByPoster = new Map<string, number>();
	for (const row of allRows) {
		const path = row.media.posterPath;
		if (!path) continue;
		const count = row.followedTalentCount ?? 1;
		countByPoster.set(path, Math.max(countByPoster.get(path) ?? 0, count));
	}
	return collapsed.map((row) => {
		const path = row.media.posterPath;
		if (!path) return row;
		const merged = countByPoster.get(path);
		return merged != null && merged > (row.followedTalentCount ?? 1)
			? { ...row, followedTalentCount: merged }
			: row;
	});
}
