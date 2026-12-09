import {
	arrBadge,
	mediaCardMeta,
	mediaPath,
	presenceLabel,
	talentListCardMeta,
	extraFollowedTalents,
	posterRatingLabel,
} from '../format';
import type { CatalogPoster } from '../query/catalog';

export type SerializedPosterCard = {
	href: string;
	title: string;
	posterPath: string | null;
	meta: string;
	badgeLabel?: string;
	badgeClass?: string;
	talent?: {
		tmdbId: number;
		name: string;
		profilePath: string | null;
	};
	extraFollowedTalents?: number;
	ratingLabel?: string;
};

export type SerializedPersonCard = {
	href: string;
	name: string;
	profilePath: string | null;
	meta: string;
};

function posterBadgeClass(badge: string | undefined): string | undefined {
	if (!badge) return undefined;
	if (badge === 'Upcoming') return 'poster-badge is-upcoming';
	if (badge === 'Missing') return 'poster-badge is-missing';
	if (badge === 'Hidden') return 'poster-badge is-hidden';
	return 'poster-badge';
}

export function serializeCatalogPoster(row: CatalogPoster): SerializedPosterCard {
	const badge = arrBadge(row);
	const extra = extraFollowedTalents(row.followedTalentCount);
	return {
		href: mediaPath(row.media.type, row.media.tmdbId),
		title: row.media.title,
		posterPath: row.media.posterPath,
		meta: mediaCardMeta(row.media),
		badgeLabel: badge ? presenceLabel(badge) : undefined,
		badgeClass: posterBadgeClass(badge),
		talent:
			row.talentTmdbId && row.talentName
				? {
						tmdbId: row.talentTmdbId,
						name: row.talentName,
						profilePath: row.talentProfilePath ?? null,
					}
				: undefined,
		extraFollowedTalents: extra > 0 ? extra : undefined,
		ratingLabel: posterRatingLabel(row.media),
	};
}

/** Home upcoming previews: title only — release year is redundant on upcoming lists. */
export function serializeCatalogPosterForHome(row: CatalogPoster): SerializedPosterCard {
	return { ...serializeCatalogPoster(row), meta: '' };
}

export function serializeFollowedTalent(row: {
	talent: {
		tmdbId: number;
		name: string;
		profilePath: string | null;
		knownForDepartment: string | null;
		placeOfBirth: string | null;
	};
}): SerializedPersonCard {
	return {
		href: `/talent/${row.talent.tmdbId}`,
		name: row.talent.name,
		profilePath: row.talent.profilePath,
		meta: talentListCardMeta(row.talent),
	};
}
