import { logger } from '../server/logger';

/** Hard ceiling per Arr request so SSR/jobs cannot hang. */
const ARR_FETCH_TIMEOUT_MS = 8_000;
const ARR_MAX_429_ATTEMPTS = 2;
const ARR_MAX_RETRY_AFTER_MS = 5_000;

export class ArrError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message);
		this.name = 'ArrError';
	}
}

export function normalizeBaseUrl(baseUrl: string): string {
	let parsed: URL;
	try {
		parsed = new URL(baseUrl.trim());
	} catch {
		throw new ArrError('URL must be a valid http(s) address', 400);
	}

	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		throw new ArrError('URL must use http or https', 400);
	}
	if (parsed.username || parsed.password) {
		throw new ArrError('URL must not contain credentials', 400);
	}
	if (!parsed.hostname) {
		throw new ArrError('URL must include a hostname', 400);
	}

	const path = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
	return `${parsed.protocol}//${parsed.host}${path}`;
}

export async function arrFetch<T>(
	baseUrl: string,
	apiKey: string,
	path: string,
	init: RequestInit = {},
	attempt = 0,
): Promise<T> {
	const url = `${normalizeBaseUrl(baseUrl)}${path}`;
	const timeoutSignal = AbortSignal.timeout(ARR_FETCH_TIMEOUT_MS);
	const signal =
		init.signal && typeof AbortSignal.any === 'function'
			? AbortSignal.any([init.signal, timeoutSignal])
			: (init.signal ?? timeoutSignal);

	let response: Response;
	try {
		response = await fetch(url, {
			...init,
			signal,
			headers: {
				Accept: 'application/json',
				'Content-Type': 'application/json',
				'X-Api-Key': apiKey,
				...init.headers,
			},
		});
	} catch (error) {
		if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
			throw new ArrError(`Arr request timed out after ${ARR_FETCH_TIMEOUT_MS}ms`, 504);
		}
		throw error;
	}

	if (response.status === 429) {
		const retryAfterHeader = response.headers.get('retry-after');
		const retryAfterMs = Math.min(
			ARR_MAX_RETRY_AFTER_MS,
			retryAfterHeader ? Number(retryAfterHeader) * 1000 : 1000 * 2 ** attempt,
		);
		logger.warn({ status: 429, retryAfterMs, path }, 'arr rate limited');
		if (attempt >= ARR_MAX_429_ATTEMPTS) {
			throw new ArrError('Arr rate limited', 429);
		}
		await new Promise((resolve) => setTimeout(resolve, retryAfterMs));
		return arrFetch<T>(baseUrl, apiKey, path, init, attempt + 1);
	}

	if (!response.ok) {
		logger.warn({ status: response.status, path }, 'arr request failed');
		throw new ArrError(`Request failed (${response.status})`, response.status);
	}

	if (response.status === 204) {
		return undefined as T;
	}

	return (await response.json()) as T;
}
