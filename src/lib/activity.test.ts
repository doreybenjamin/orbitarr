import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { describeActivity } from './activity';

describe('describeActivity', () => {
	it('explains automated and manual additions', () => {
		assert.match(
			describeActivity('movie_added', { title: 'Heat', reason: 'follow_automation' }),
			/Heat.*automation/,
		);
		assert.match(describeActivity('series_added', { title: 'The Bear', reason: 'manual' }), /manual/);
		assert.match(describeActivity('arr_media_updated', { title: 'Dune', target: 'radarr' }), /Dune.*Radarr/);
		assert.match(describeActivity('media_hidden', { title: 'Quay' }), /Quay hidden/);
		assert.match(describeActivity('media_unhidden', { title: 'Quay' }), /Quay shown again/);
		assert.match(describeActivity('tmdb_language_set', { language: 'ja-JP' }), /ja-JP/);
		assert.match(describeActivity('tmdb_language_refresh', null), /Follows and library links are kept/);
	});
});
