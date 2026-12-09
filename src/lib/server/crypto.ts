import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { requireEncryptionKey } from './env';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function keyBytes(): Buffer {
	const raw = requireEncryptionKey();
	const hex = Buffer.from(raw, 'hex');
	if (hex.length === 32) {
		return hex;
	}
	const b64 = Buffer.from(raw, 'base64');
	if (b64.length === 32) {
		return b64;
	}
	return createHash('sha256').update(raw).digest();
}

export function encryptSecret(plaintext: string): string {
	const iv = randomBytes(IV_LENGTH);
	const cipher = createCipheriv(ALGORITHM, keyBytes(), iv);
	const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
	const tag = cipher.getAuthTag();
	return Buffer.concat([iv, tag, encrypted]).toString('base64');
}

export function decryptSecret(payload: string): string {
	const buffer = Buffer.from(payload, 'base64');
	if (buffer.length < IV_LENGTH + AUTH_TAG_LENGTH + 1) {
		throw new Error('Invalid encrypted payload');
	}
	const iv = buffer.subarray(0, IV_LENGTH);
	const tag = buffer.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
	const encrypted = buffer.subarray(IV_LENGTH + AUTH_TAG_LENGTH);
	const decipher = createDecipheriv(ALGORITHM, keyBytes(), iv);
	decipher.setAuthTag(tag);
	return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}
