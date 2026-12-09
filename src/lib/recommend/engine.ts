export type ProfileCount = {
	profileId: string;
	profileName: string;
	count: number;
};

export type TagCount = {
	tagId: string;
	label: string;
	count: number;
};

export type RecommendationResult = {
	profileId: string | null;
	isTie: boolean;
	counts: Record<string, number>;
	tagIds: string[];
	tagCounts: Record<string, number>;
};

function byCountThenName<T extends { count: number }>(
	a: T,
	b: T,
	nameOf: (item: T) => string,
	idOf: (item: T) => string,
): number {
	if (b.count !== a.count) {
		return b.count - a.count;
	}
	const names = nameOf(a).localeCompare(nameOf(b));
	if (names !== 0) {
		return names;
	}
	return idOf(a).localeCompare(idOf(b));
}

export function calculateRecommendedProfile(
	profiles: ProfileCount[],
	tags: TagCount[] = [],
	titleCount = 0,
): RecommendationResult {
	const counts: Record<string, number> = {};
	for (const profile of profiles) {
		counts[profile.profileId] = profile.count;
	}

	const tagCounts: Record<string, number> = {};
	for (const tag of tags) {
		tagCounts[tag.tagId] = tag.count;
	}

	if (profiles.length === 0) {
		return { profileId: null, isTie: false, counts, tagIds: recommendTags(tags, titleCount), tagCounts };
	}

	const sorted = [...profiles].sort((a, b) =>
		byCountThenName(a, b, (item) => item.profileName, (item) => item.profileId),
	);
	const top = sorted[0];
	const isTie = sorted.length > 1 && sorted[1].count === top.count;

	return {
		profileId: top.profileId,
		isTie,
		counts,
		tagIds: recommendTags(tags, titleCount),
		tagCounts,
	};
}

function recommendTags(tags: TagCount[], titleCount: number): string[] {
	if (tags.length === 0) {
		return [];
	}
	const threshold = Math.max(1, Math.ceil(titleCount * 0.3));
	const sorted = [...tags]
		.filter((tag) => tag.count >= threshold)
		.sort((a, b) => byCountThenName(a, b, (item) => item.label, (item) => item.tagId));
	return sorted.slice(0, 5).map((tag) => tag.tagId);
}
