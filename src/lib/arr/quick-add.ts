import type { talentFollows } from '../db/schema';
import type { CatalogPoster } from '../query/catalog';
import type { ArrSnapshot } from './public';

type FollowRow = typeof talentFollows.$inferSelect;

export function followQualityProfileId(
	follow: FollowRow | null | undefined,
	type: 'movie' | 'series',
): string | null {
	if (!follow) {
		return null;
	}
	if (type === 'movie') {
		return follow.selectedMovieQualityProfileId ?? follow.recommendedMovieQualityProfileId;
	}
	return follow.selectedSeriesQualityProfileId ?? follow.recommendedSeriesQualityProfileId;
}

export function followTagIds(
	follow: FollowRow | null | undefined,
	type: 'movie' | 'series',
): string[] {
	if (!follow) {
		return [];
	}
	if (type === 'movie') {
		return follow.selectedMovieTagIds ?? follow.recommendedMovieTagIds ?? [];
	}
	return follow.selectedSeriesTagIds ?? follow.recommendedSeriesTagIds ?? [];
}

export function defaultQualityProfileId(snapshot: ArrSnapshot): string {
	return snapshot.qualityProfiles.find((profile) => profile.id)?.id ?? '';
}

export function isQuickAddEligible(row: CatalogPoster): boolean {
	if (row.hidden) {
		return false;
	}
	if (row.hasFile === true) {
		return false;
	}
	if (row.hasFile === false || row.arrStatus) {
		return false;
	}
	return true;
}

export function resolveQuickAdd(
	row: CatalogPoster,
	follow: FollowRow | null | undefined,
	snapshot: ArrSnapshot,
): { canAdd: boolean; qualityProfileId: string; tagIds: string[] } {
	if (!isQuickAddEligible(row)) {
		return { canAdd: false, qualityProfileId: '', tagIds: [] };
	}
	const type = row.media.type;
	const qualityProfileId =
		followQualityProfileId(follow, type) || defaultQualityProfileId(snapshot);
	const tagIds = followTagIds(follow, type);
	return {
		canAdd: Boolean(qualityProfileId),
		qualityProfileId,
		tagIds,
	};
}
