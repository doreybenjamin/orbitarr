import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { missingHeadlineCrewRoles } from './title-credits';

describe('missingHeadlineCrewRoles', () => {
	it('flags movies missing a director credit', () => {
		assert.equal(
			missingHeadlineCrewRoles(
				{ type: 'movie' } as unknown as Parameters<typeof missingHeadlineCrewRoles>[0],
				[{ creditType: 'crew', department: 'Writing', job: 'Screenplay' }],
			),
			true,
		);
		assert.equal(
			missingHeadlineCrewRoles(
				{ type: 'movie' } as unknown as Parameters<typeof missingHeadlineCrewRoles>[0],
				[{ creditType: 'crew', department: 'Directing', job: 'Director' }],
			),
			false,
		);
	});

	it('flags series missing creator and director credits', () => {
		assert.equal(
			missingHeadlineCrewRoles(
				{ type: 'series' } as unknown as Parameters<typeof missingHeadlineCrewRoles>[0],
				[{ creditType: 'crew', department: 'Sound', job: 'Original Music Composer' }],
			),
			true,
		);
		assert.equal(
			missingHeadlineCrewRoles(
				{ type: 'series' } as unknown as Parameters<typeof missingHeadlineCrewRoles>[0],
				[{ creditType: 'crew', department: 'Writing', job: 'Creator' }],
			),
			false,
		);
	});
});
