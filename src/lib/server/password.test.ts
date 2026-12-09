import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashPassword, verifyPasswordHash } from './password';

describe('password hashing', () => {
	it('accepts the right password and rejects others', async () => {
		const stored = await hashPassword('correct horse');
		assert.ok(stored.startsWith('scrypt$'));
		assert.equal(await verifyPasswordHash('correct horse', stored), true);
		assert.equal(await verifyPasswordHash('wrong', stored), false);
	});

	it('salts each hash', async () => {
		assert.notEqual(await hashPassword('same'), await hashPassword('same'));
	});

	it('rejects malformed stored values', async () => {
		assert.equal(await verifyPasswordHash('x', 'plain'), false);
	});
});
