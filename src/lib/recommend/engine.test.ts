import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calculateRecommendedProfile } from './engine';

describe('calculateRecommendedProfile', () => {
	it('returns null when there is no library signal', () => {
		const result = calculateRecommendedProfile([]);
		assert.equal(result.profileId, null);
		assert.equal(result.isTie, false);
	});

	it('picks the most frequent profile', () => {
		const result = calculateRecommendedProfile([
			{ profileId: 'a', profileName: 'HD', count: 2 },
			{ profileId: 'b', profileName: 'UHD', count: 5 },
		]);
		assert.equal(result.profileId, 'b');
		assert.equal(result.isTie, false);
		assert.equal(result.counts.b, 5);
	});

	it('breaks a count tie by profile name then id', () => {
		const result = calculateRecommendedProfile([
			{ profileId: 'z', profileName: 'UHD', count: 3 },
			{ profileId: 'a', profileName: 'UHD', count: 3 },
			{ profileId: 'm', profileName: 'HD', count: 3 },
		]);
		assert.equal(result.profileId, 'm');
		assert.equal(result.isTie, true);
	});

	it('recommends tags that meet the frequency threshold', () => {
		const result = calculateRecommendedProfile(
			[{ profileId: 'a', profileName: 'HD', count: 4 }],
			[
				{ tagId: 't1', label: 'orbitarr', count: 3 },
				{ tagId: 't2', label: 'rare', count: 1 },
			],
			4,
		);
		assert.deepEqual(result.tagIds, ['t1']);
	});
});
