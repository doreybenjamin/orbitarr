import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { decryptSecret, encryptSecret } from '../server/crypto';
import { credentialSlotStatus, tmdbCredentialStatus } from './service-credentials';

const KEY = '11'.repeat(32);

describe('service credentials', () => {
	const previous = process.env.ORBITARR_ENCRYPTION_KEY;

	afterEach(() => {
		if (previous === undefined) {
			delete process.env.ORBITARR_ENCRYPTION_KEY;
		} else {
			process.env.ORBITARR_ENCRYPTION_KEY = previous;
		}
	});

	it('encrypts and decrypts a credential round trip', () => {
		process.env.ORBITARR_ENCRYPTION_KEY = KEY;
		const plaintext = 'tmdb-v4-example-token';
		const stored = encryptSecret(plaintext);
		assert.notEqual(stored, plaintext);
		assert.equal(stored.includes(plaintext), false);
		assert.equal(decryptSecret(stored), plaintext);
	});

	it('prefers an environment value over a stored credential', () => {
		assert.deepEqual(credentialSlotStatus('from-env', true), {
			source: 'environment',
			configured: true,
		});
		assert.deepEqual(credentialSlotStatus(undefined, true), {
			source: 'database',
			configured: true,
		});
		assert.deepEqual(credentialSlotStatus(undefined, false), {
			source: 'missing',
			configured: false,
		});
	});

	it('masks credentials in the status returned to the client', () => {
		const secret = 'v4-token-must-not-leak';
		const status = tmdbCredentialStatus({
			envAccessToken: secret,
			envApiKey: undefined,
			hasStoredAccessToken: false,
			hasStoredApiKey: true,
		});
		const encoded = JSON.stringify(status);
		assert.equal(encoded.includes(secret), false);
		assert.deepEqual(status.accessToken, { source: 'environment', configured: true });
		assert.deepEqual(status.apiKey, { source: 'database', configured: true });
		assert.equal(status.configured, true);
		assert.equal(
			tmdbCredentialStatus({
				hasStoredAccessToken: false,
				hasStoredApiKey: false,
			}).configured,
			false,
		);
	});
});
