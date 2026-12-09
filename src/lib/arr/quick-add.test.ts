import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveQuickAdd } from './quick-add';
import type { CatalogPoster } from '../query/catalog';

const baseRow: CatalogPoster = {
	media: {
		id: 'media-1',
		type: 'movie',
		tmdbId: 42,
		title: 'Test',
		originalTitle: null,
		overview: null,
		posterPath: null,
		backdropPath: null,
		releaseDate: '2026-01-01',
		firstAirDate: null,
		imdbId: null,
		tvdbId: null,
		status: null,
		runtime: null,
		seasonCount: null,
		episodeCount: null,
		genres: null,
		lastSyncedAt: null,
		creditsSyncedAt: null,
		voteAverage: null,
		originCountries: null,
		createdAt: new Date(),
		updatedAt: new Date(),
	},
	hasFile: null,
	arrStatus: null,
};

describe('resolveQuickAdd', () => {
	it('returns profile and tags from follow preferences', () => {
		const result = resolveQuickAdd(
			baseRow,
			{
				id: 'follow-1',
				talentId: 'talent-1',
				followMovies: true,
				followSeries: true,
				automationEnabled: false,
				automationRoleTypes: [],
				recommendationCounts: null,
				recommendationIsTieMovie: false,
				recommendationIsTieSeries: false,
				selectedMovieQualityProfileId: null,
				selectedSeriesQualityProfileId: null,
				recommendedMovieQualityProfileId: 'profile-movie',
				recommendedSeriesQualityProfileId: 'profile-series',
				selectedMovieTagIds: null,
				selectedSeriesTagIds: null,
				recommendedMovieTagIds: ['tag-a', 'tag-b'],
				recommendedSeriesTagIds: ['tag-c'],
				createdAt: new Date(),
				updatedAt: new Date(),
			},
			{ instance: null, qualityProfiles: [{ id: 'fallback', name: 'HD' }], tags: [] },
		);

		assert.equal(result.canAdd, true);
		assert.equal(result.qualityProfileId, 'profile-movie');
		assert.deepEqual(result.tagIds, ['tag-a', 'tag-b']);
	});

	it('skips titles already linked to Arr', () => {
		const result = resolveQuickAdd(
			{ ...baseRow, hasFile: false, arrStatus: 'released' },
			null,
			{ instance: null, qualityProfiles: [{ id: 'fallback', name: 'HD' }], tags: [] },
		);

		assert.equal(result.canAdd, false);
	});
});
