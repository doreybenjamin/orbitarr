import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	invalidateSuggestedCollaboratorsCache,
	listSuggestedTalentCollaborators,
} from './suggested-collaborators';

describe('suggested collaborators cache', () => {
	it('exports invalidateSuggestedCollaboratorsCache without throwing', () => {
		assert.doesNotThrow(() => invalidateSuggestedCollaboratorsCache());
	});

	it('listSuggestedTalentCollaborators is a function', () => {
		assert.equal(typeof listSuggestedTalentCollaborators, 'function');
	});
});
