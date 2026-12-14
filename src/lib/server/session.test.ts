import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { createSessionToken, isValidSessionToken, signSessionToken, verifySessionToken } from './auth';

beforeEach(() => {
	process.env.ORBITARR_AUTH_SECRET = 'test-only-auth-secret';
});

afterEach(() => {
	delete process.env.ORBITARR_AUTH_SECRET;
	delete process.env.ORBITARR_AUTH_PASSWORD;
});

const state = { credential: 'scrypt$1$salt$hash', generation: 0 };

test('a session ends when ORBITARR_AUTH_PASSWORD changes', async () => {
	process.env.ORBITARR_AUTH_PASSWORD = 'first-test-password';
	const token = await createSessionToken();
	assert.equal(await isValidSessionToken(token), true);

	process.env.ORBITARR_AUTH_PASSWORD = 'second-test-password';
	assert.equal(await isValidSessionToken(token), false);
});

test('a session ends when the stored password is replaced, as by a restore', () => {
	const token = signSessionToken(state);
	assert.equal(verifySessionToken(token, state), true);
	assert.equal(verifySessionToken(token, { ...state, credential: 'scrypt$1$other$hash' }), false);
});

test('a session ends when the generation moves on, as on logout', () => {
	const token = signSessionToken(state);
	assert.equal(verifySessionToken(token, { ...state, generation: 1 }), false);
});

test('a token does not carry anything about the password', () => {
	const [, , ...rest] = signSessionToken(state).split('.');
	assert.equal(rest.length, 1);
});

test('a tampered or expired token is refused', (t) => {
	const token = signSessionToken(state);
	assert.equal(verifySessionToken(`${token}x`, state), false);
	assert.equal(verifySessionToken(undefined, state), false);
	t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 8 * 24 * 60 * 60 * 1000 });
	assert.equal(verifySessionToken(token, state), false);
});
