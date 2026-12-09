import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { runDbOperation } from '../db/client';
import { HOUSEHOLD_SETTINGS_ID, appSettings } from '../db/schema';
import { env, requireAuthSecret } from './env';
import { hashPassword, verifyPasswordHash } from './password';

const COOKIE_NAME = 'orbitarr_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function sign(value: string): string {
	return createHmac('sha256', requireAuthSecret()).update(value).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
	const left = Buffer.from(a);
	const right = Buffer.from(b);
	if (left.length !== right.length) {
		return false;
	}
	return timingSafeEqual(left, right);
}

// A stored password is never removed, so a positive answer can be cached for good.
let storedPasswordKnown = false;

async function readStoredHash(): Promise<string | null> {
	if (!env.databaseUrl || process.env.NODE_TEST_CONTEXT) {
		return null;
	}
	try {
		return await runDbOperation('auth.password.read', async (db) => {
			const [row] = await db
				.select({ hash: appSettings.passwordHash })
				.from(appSettings)
				.where(eq(appSettings.id, HOUSEHOLD_SETTINGS_ID))
				.limit(1);
			return row?.hash ?? null;
		});
	} catch {
		return null;
	}
}

/** True when a password exists: ORBITARR_AUTH_PASSWORD, or one chosen on the setup page. */
export async function hasPassword(): Promise<boolean> {
	if (env.authPassword || storedPasswordKnown) {
		return true;
	}
	storedPasswordKnown = Boolean(await readStoredHash());
	return storedPasswordKnown;
}

export async function isAuthConfigured(): Promise<boolean> {
	return Boolean(env.authSecret) && (await hasPassword());
}

export async function verifyPassword(password: string): Promise<boolean> {
	if (env.authPassword) {
		const left = createHash('sha256').update(password).digest();
		const right = createHash('sha256').update(env.authPassword).digest();
		return timingSafeEqual(left, right);
	}
	const hash = await readStoredHash();
	return hash ? verifyPasswordHash(password, hash) : false;
}

/** First-run setup. Returns false when a password already exists, so nobody can overwrite it. */
export async function setInitialPassword(password: string): Promise<boolean> {
	if (await hasPassword()) {
		return false;
	}
	const hash = await hashPassword(password);
	const saved = await runDbOperation('auth.password.set', async (db) => {
		await db
			.insert(appSettings)
			.values({ id: HOUSEHOLD_SETTINGS_ID })
			.onConflictDoNothing({ target: appSettings.id });
		const rows = await db
			.update(appSettings)
			.set({ passwordHash: hash, updatedAt: new Date() })
			.where(and(eq(appSettings.id, HOUSEHOLD_SETTINGS_ID), isNull(appSettings.passwordHash)))
			.returning({ id: appSettings.id });
		return rows.length > 0;
	});
	if (saved) {
		storedPasswordKnown = true;
	}
	return saved;
}

export function createSessionToken(): string {
	const expiresAt = Date.now() + SESSION_TTL_MS;
	const nonce = randomBytes(16).toString('base64url');
	const payload = `${expiresAt}.${nonce}`;
	return `${payload}.${sign(payload)}`;
}

export function isValidSessionToken(token: string | undefined): boolean {
	if (!token) {
		return false;
	}
	const lastDot = token.lastIndexOf('.');
	if (lastDot <= 0) {
		return false;
	}
	const payload = token.slice(0, lastDot);
	const signature = token.slice(lastDot + 1);
	if (!safeEqual(sign(payload), signature)) {
		return false;
	}
	const expiresAt = Number(payload.split('.')[0]);
	return Number.isFinite(expiresAt) && expiresAt > Date.now();
}

export function sessionCookie(token: string): string {
	const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
	return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax${secure}; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
}

export function clearSessionCookie(): string {
	const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
	return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax${secure}; Max-Age=0`;
}

export function readSessionCookie(cookieHeader: string | null): string | undefined {
	if (!cookieHeader) {
		return undefined;
	}
	const parts = cookieHeader.split(';');
	for (const part of parts) {
		const [name, ...rest] = part.trim().split('=');
		if (name === COOKIE_NAME) {
			return rest.join('=');
		}
	}
	return undefined;
}

export { COOKIE_NAME };
