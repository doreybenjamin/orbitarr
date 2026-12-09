import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatKnownForTitles, formatVoteAverage, mediaCardMeta, talentCardMeta, talentListCardMeta, suggestedTalentCardMeta, posterRatingLabel } from './format';

describe('media ratings and talent associations', () => {
	it('formats TMDb vote averages for display', () => {
		assert.equal(formatVoteAverage(7.845), '7.8/10');
		assert.equal(formatVoteAverage(0), null);
		assert.equal(formatVoteAverage(null), null);
	});

	it('builds poster rating labels from media rows', () => {
		assert.equal(posterRatingLabel({ voteAverage: 8.2 }), '8.2/10');
		assert.equal(posterRatingLabel({ voteAverage: null }), undefined);
	});

	it('builds poster meta with year and extra details', () => {
		assert.equal(
			mediaCardMeta(
				{ releaseDate: '2010-07-16', firstAirDate: null },
				'Dom Cobb',
			),
			'2010 · Dom Cobb',
		);
	});

	it('summarizes known-for titles for talent cards', () => {
		assert.equal(formatKnownForTitles(['Inception', 'The Dark Knight', 'Interstellar']), 'Inception, The Dark Knight, Interstellar');
		assert.equal(talentCardMeta({ department: 'Acting', knownFor: ['Dune', 'Blade Runner 2049'] }), 'Dune, Blade Runner 2049');
		assert.equal(talentCardMeta({ department: 'Directing', followed: true }), 'Directing · Following');
	});

	it('shows country on talent list cards', () => {
		assert.equal(
			talentListCardMeta({ placeOfBirth: 'Los Angeles, California, USA', knownForDepartment: 'Acting' }),
			'United States',
		);
		assert.equal(talentListCardMeta({ placeOfBirth: null, knownForDepartment: 'Directing' }), 'Directing');
	});

	it('formats suggested talent collaboration counts', () => {
		assert.equal(suggestedTalentCardMeta(1), '1 title with people you follow');
		assert.equal(suggestedTalentCardMeta(5), '5 titles with people you follow');
	});
});
