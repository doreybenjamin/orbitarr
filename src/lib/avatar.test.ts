import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { avatarFallbackBackground, avatarFallbackHue, avatarInitials } from './avatar';

describe('avatarInitials', () => {
	it('returns first and last initials', () => {
		assert.equal(avatarInitials('Idris Elba'), 'IE');
	});

	it('returns a single initial for one word', () => {
		assert.equal(avatarInitials('Madonna'), 'M');
	});

	it('returns ? for empty names', () => {
		assert.equal(avatarInitials('   '), '?');
	});
});

describe('avatarFallbackHue', () => {
	it('is deterministic for the same name', () => {
		assert.equal(avatarFallbackHue('Alex Gurvits'), avatarFallbackHue('Alex Gurvits'));
	});

	it('changes when the name changes', () => {
		assert.notEqual(avatarFallbackHue('Alex Gurvits'), avatarFallbackHue('Barry Ackroyd'));
	});
});

describe('avatarFallbackBackground', () => {
	it('returns an hsl gradient', () => {
		assert.match(avatarFallbackBackground('Alex Gurvits'), /^linear-gradient\(165deg, hsl\(\d+ /);
	});
});
