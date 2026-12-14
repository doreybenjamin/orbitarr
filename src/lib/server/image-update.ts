// The published image, read with the OCI distribution API: sign in at /token, then list the tags (`Link` gives the next page).
const REGISTRY = 'https://ghcr.io';
const REPOSITORY = 'doreybenjamin/orbitarr';
const CHECK_INTERVAL_MS = 6 * 3_600_000;
const RETRY_MS = 5 * 60_000;
const TIMEOUT_MS = 30_000;
const MAX_PAGES = 20;

const VERSION = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.]+)?$/;

/** The highest published version (tags `vX.Y.Z`, pre-releases left out) that is above the current one, or null. */
export function newerRelease(current: string, tags: readonly string[]): string | null {
	const running = VERSION.exec(current);
	if (!running) return null;
	let best = running.slice(1, 4).map(Number);
	// A pre-release is below the final version of the same number.
	let inclusive = running[4] !== undefined;
	let found: string | null = null;
	for (const tag of tags) {
		const match = tag.startsWith('v') ? VERSION.exec(tag.slice(1)) : null;
		if (!match || match[4] !== undefined) continue;
		const parts = match.slice(1, 4).map(Number);
		const gap = parts.map((n, i) => n - best[i]).find((d) => d !== 0) ?? 0;
		if (gap > 0 || (gap === 0 && inclusive)) {
			best = parts;
			inclusive = false;
			found = tag.slice(1);
		}
	}
	return found;
}

class RegistryRefusal extends Error {
	constructor(readonly status: number) {
		super('Registry refused');
	}
}

/** A code fit for the log: the HTTP status, else the network error code or the error's name, never its message. */
function reason(error: unknown): string {
	if (error instanceof RegistryRefusal) return `HTTP ${error.status}`;
	const { name, cause } = (error ?? {}) as { name?: unknown; cause?: { code?: unknown } };
	const code = String(cause?.code ?? name);
	return /^\w+$/.test(code) ? code : 'unknown';
}

interface Options {
	currentVersion: string;
	now?: () => number;
	fetchImpl?: typeof fetch;
	onFailure: (message: string) => void;
}

/**
 * Says whether a newer image of Orbitarr is published. Reads the registry only: it pulls nothing and updates nothing.
 * The image is public: no credential is sent.
 */
export class ImageUpdateCheck {
	private found: string | null = null;
	private nextAt = 0;

	constructor(private readonly options: Options) {}

	newer(): string | null {
		return this.found;
	}

	/** At most one question every six hours, or five minutes after a failure. A failure keeps the last answer. */
	async tick(): Promise<void> {
		const { currentVersion, now = Date.now, onFailure } = this.options;
		const at = now();
		if (at < this.nextAt) return;
		// Set before the question, so that pages loaded meanwhile do not ask it again.
		this.nextAt = at + CHECK_INTERVAL_MS;
		try {
			this.found = newerRelease(currentVersion, await this.tags());
		} catch (error) {
			this.nextAt = at + RETRY_MS;
			onFailure(`Update check failed (${reason(error)}).`);
		}
	}

	private async get(url: string, authorization?: string) {
		const response = await (this.options.fetchImpl ?? fetch)(url, {
			headers: { Accept: 'application/json', ...(authorization && { Authorization: authorization }) },
			redirect: 'manual',
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!response.ok) throw new RegistryRefusal(response.status);
		const body = (await response.json()) as { token?: unknown; tags?: unknown } | null;
		return { body: body ?? {}, link: response.headers.get('Link') };
	}

	private async tags(): Promise<string[]> {
		const signIn = await this.get(`${REGISTRY}/token?service=ghcr.io&scope=repository:${REPOSITORY}:pull`);
		if (typeof signIn.body.token !== 'string') throw new Error('No token');
		const bearer = `Bearer ${signIn.body.token}`;

		const tags: string[] = [];
		let path: string | undefined = `/v2/${REPOSITORY}/tags/list?n=1000`;
		for (let page = 0; path && page < MAX_PAGES; page += 1) {
			const { body, link }: Awaited<ReturnType<ImageUpdateCheck['get']>> = await this.get(`${REGISTRY}${path}`, bearer);
			if (!Array.isArray(body.tags)) throw new Error('No tags');
			tags.push(...body.tags.filter((tag): tag is string => typeof tag === 'string'));
			// Only a path of the registry itself is followed.
			path = /<(\/v2\/[^>]*)>\s*;\s*rel="next"/.exec(link ?? '')?.[1];
		}
		return tags;
	}
}
