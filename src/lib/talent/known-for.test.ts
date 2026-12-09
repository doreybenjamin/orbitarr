import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseKnownForTitles } from './known-for';

describe('parseKnownForTitles', () => {
	it('reads movie and series titles from TMDb known_for payloads', () => {
		assert.deepEqual(
			parseKnownForTitles([
				{ title: 'Inception', media_type: 'movie' },
				{ name: 'Breaking Bad', media_type: 'tv' },
				{ title: 'Inception', media_type: 'movie' },
				{ title: 'Interstellar', media_type: 'movie' },
				{ title: 'Tenet', media_type: 'movie' },
			]),
			['Inception', 'Breaking Bad', 'Interstellar'],
		);
	});
});
