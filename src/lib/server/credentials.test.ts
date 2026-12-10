import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { verifyCredentials } from './auth';
import { normalizeUsername } from './username';

afterEach(() => {
	delete process.env.ORBITARR_AUTH_USERNAME;
	delete process.env.ORBITARR_AUTH_PASSWORD;
});

test('a username is trimmed, and refused when empty or too long', () => {
	assert.equal(normalizeUsername('  Ben '), 'Ben');
	for (const value of ['', '   ', 'a'.repeat(65), undefined, 12]) {
		assert.equal(normalizeUsername(value), null);
	}
});

test('signing in needs both the username and the password', async () => {
	process.env.ORBITARR_AUTH_USERNAME = 'Ben';
	process.env.ORBITARR_AUTH_PASSWORD = 'test-only-password';
	assert.equal(await verifyCredentials('Ben', 'test-only-password'), true);
	// Phone keyboards capitalise the first letter.
	assert.equal(await verifyCredentials(' ben ', 'test-only-password'), true);
	assert.equal(await verifyCredentials('other', 'test-only-password'), false);
	assert.equal(await verifyCredentials('Ben', 'wrong-password'), false);
});

test('without a chosen username, it is "admin"', async () => {
	process.env.ORBITARR_AUTH_PASSWORD = 'test-only-password';
	assert.equal(await verifyCredentials('admin', 'test-only-password'), true);
	assert.equal(await verifyCredentials('', 'test-only-password'), false);
});
