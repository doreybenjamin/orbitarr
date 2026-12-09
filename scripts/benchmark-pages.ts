/**
 * Mesure les temps de chargement des pages Orbitarr en production.
 *
 * Usage :
 *   npm run benchmark:pages -- --url https://orbitarr.example.com --password "votre-mot-de-passe"
 *
 * Variables d'environnement optionnelles :
 *   ORBITARR_BENCHMARK_URL            Base URL (alternative to --url)
 *   ORBITARR_AUTH_PASSWORD            Password (alternative to --password)
 *   ORBITARR_BENCHMARK_RUNS=3         Measurements per page (default: 3)
 *   ORBITARR_BENCHMARK_CONCURRENCY=1  Parallel requests per page (default: 1)
 *   ORBITARR_BENCHMARK_TIMEOUT_MS=30000 HTTP timeout in ms (default: 30000)
 *   ORBITARR_BENCHMARK_MAX_DYNAMIC=9  Maximum dynamic routes (default: 9)
 *   ORBITARR_BENCHMARK_OUTPUT         JSON output file (default: benchmark-results.json)
 */

const STATIC_ROUTES = [
	'/',
	'/login',
	'/talent',
	'/library',
	'/library?type=movie',
	'/library?type=series',
	'/movies',
	'/series',
	'/hidden',
	'/upcoming',
	'/activity',
	'/settings',
	'/trending/movies',
	'/trending/series',
] as const;

const DYNAMIC_ROUTE_PATTERNS = [
	/^\/talent\/\d+$/,
	/^\/movies\/\d+$/,
	/^\/series\/\d+$/,
] as const;

const DEFAULT_RUNS = 3;
const DEFAULT_CONCURRENCY = 1;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_DYNAMIC_ROUTES = 9;

type TimingStats = {
	min: number;
	avg: number;
	max: number;
	p50: number;
	p95: number;
	p99: number;
};

type PageResult = {
	path: string;
	status: number;
	ok: boolean;
	redirected: boolean;
	finalUrl: string;
	ttfbMs: number;
	totalMs: number;
	sizeBytes: number;
	timeout: boolean;
	serverError5xx: boolean;
	error?: string;
};

type PageSummary = {
	path: string;
	status: number;
	ok: boolean;
	runs: number;
	ttfbMs: TimingStats;
	totalMs: TimingStats;
	sizeBytes: number;
	errors: number;
	timeouts: number;
	serverErrors5xx: number;
	error?: string;
};

type BenchmarkReport = {
	baseUrl: string;
	measuredAt: string;
	runsPerPage: number;
	concurrency: number;
	timeoutMs: number;
	maxDynamicRoutes: number;
	pages: PageSummary[];
	totals: {
		errors: number;
		timeouts: number;
		serverErrors5xx: number;
	};
};

type BenchmarkConfig = {
	url: string;
	password: string;
	runs: number;
	concurrency: number;
	timeoutMs: number;
	maxDynamicRoutes: number;
	output: string;
};

function parsePositiveInt(raw: string, label: string): number {
	const value = Number(raw);
	if (!Number.isFinite(value) || value <= 0 || !Number.isInteger(value)) {
		throw new Error(`${label} must be a positive integer (received: ${JSON.stringify(raw)}).`);
	}
	return value;
}

function parseOptionalPositiveInt(
	raw: string | undefined,
	fallback: number,
	label: string,
): number {
	if (raw === undefined || raw.trim() === '') {
		return fallback;
	}
	return parsePositiveInt(raw, label);
}

function parseArgs(argv: string[]): BenchmarkConfig {
	let url = process.env.ORBITARR_BENCHMARK_URL ?? '';
	let password = process.env.ORBITARR_AUTH_PASSWORD ?? '';
	let runs = parseOptionalPositiveInt(
		process.env.ORBITARR_BENCHMARK_RUNS,
		DEFAULT_RUNS,
		'ORBITARR_BENCHMARK_RUNS / --runs',
	);
	let concurrency = parseOptionalPositiveInt(
		process.env.ORBITARR_BENCHMARK_CONCURRENCY,
		DEFAULT_CONCURRENCY,
		'ORBITARR_BENCHMARK_CONCURRENCY / --concurrency',
	);
	let timeoutMs = parseOptionalPositiveInt(
		process.env.ORBITARR_BENCHMARK_TIMEOUT_MS,
		DEFAULT_TIMEOUT_MS,
		'ORBITARR_BENCHMARK_TIMEOUT_MS / --timeout',
	);
	let maxDynamicRoutes = parseOptionalPositiveInt(
		process.env.ORBITARR_BENCHMARK_MAX_DYNAMIC,
		DEFAULT_MAX_DYNAMIC_ROUTES,
		'ORBITARR_BENCHMARK_MAX_DYNAMIC / --max-dynamic',
	);
	let output = process.env.ORBITARR_BENCHMARK_OUTPUT ?? 'benchmark-results.json';

	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === '--url' && argv[i + 1]) {
			url = argv[++i];
		} else if (arg === '--password' && argv[i + 1]) {
			password = argv[++i];
		} else if (arg === '--runs' && argv[i + 1]) {
			runs = parsePositiveInt(argv[++i], '--runs');
		} else if (arg === '--concurrency' && argv[i + 1]) {
			concurrency = parsePositiveInt(argv[++i], '--concurrency');
		} else if (arg === '--timeout' && argv[i + 1]) {
			timeoutMs = parsePositiveInt(argv[++i], '--timeout');
		} else if (arg === '--max-dynamic' && argv[i + 1]) {
			maxDynamicRoutes = parsePositiveInt(argv[++i], '--max-dynamic');
		} else if (arg === '--output' && argv[i + 1]) {
			output = argv[++i];
		} else if (arg === '--help' || arg === '-h') {
			printHelp();
			process.exit(0);
		}
	}

	return { url, password, runs, concurrency, timeoutMs, maxDynamicRoutes, output };
}

function printHelp() {
	console.log(`Orbitarr — benchmark des temps de chargement

Usage :
  npm run benchmark:pages -- --url https://orbitarr.example.com --password "mot-de-passe"

Options :
  --url <url>              URL de base du site en production
  --password <pwd>         Mot de passe Orbitarr (ORBITARR_AUTH_PASSWORD)
  --runs <n>               Measurements per page (default: 3)
  --concurrency <n>        Parallel requests per page (default: 1)
  --timeout <ms>           HTTP timeout in milliseconds (default: 30000)
  --max-dynamic <n>        Maximum mixed dynamic routes (default: 9)
  --output <file>          JSON output file (default: benchmark-results.json)

Le script mesure pour chaque page :
  - TTFB (temps jusqu'au premier octet)
  - Total HTTP response time
  - Received HTML size
  - Percentiles p50 / p95 / p99
  - Error, timeout, and 5xx counts
`);
}

function normalizeBaseUrl(url: string): string {
	return url.replace(/\/+$/, '');
}

function toPath(url: string, baseUrl: string): string {
	const parsed = new URL(url);
	const base = new URL(baseUrl);
	if (parsed.origin !== base.origin) {
		return parsed.pathname + parsed.search;
	}
	return parsed.pathname + parsed.search;
}

function isDynamicRoute(path: string): boolean {
	const pathname = path.split('?')[0] ?? path;
	return DYNAMIC_ROUTE_PATTERNS.some((pattern) => pattern.test(pathname));
}

function extractLinks(html: string, baseUrl: string): string[] {
	const hrefs = new Set<string>();
	const regex = /href="([^"]+)"/g;
	for (const match of html.matchAll(regex)) {
		const href = match[1];
		if (!href || href.startsWith('#') || href.startsWith('mailto:')) {
			continue;
		}
		try {
			const absolute = new URL(href, baseUrl);
			const path = absolute.pathname + absolute.search;
			if (isDynamicRoute(path)) {
				hrefs.add(path);
			}
		} catch {
			// Ignore invalid URLs in markup.
		}
	}
	return [...hrefs].sort();
}

function isTimeoutError(error: unknown): boolean {
	if (!(error instanceof Error)) {
		return false;
	}
	return error.name === 'AbortError' || /timeout|aborted|abort/i.test(error.message);
}

function sanitizeErrorMessage(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	return message
		.replace(/orbitarr_session=[^;\s]+/gi, 'orbitarr_session=[redacted]')
		.replace(/password[=:]\s*\S+/gi, 'password=[redacted]');
}

async function fetchWithTimeout(
	url: string,
	options: RequestInit,
	timeoutMs: number,
): Promise<Response> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		return await fetch(url, { ...options, signal: controller.signal });
	} finally {
		clearTimeout(timer);
	}
}

async function login(
	baseUrl: string,
	password: string,
	timeoutMs: number,
): Promise<string | undefined> {
	const response = await fetchWithTimeout(
		`${baseUrl}/api/auth/login`,
		{
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ password }),
		},
		timeoutMs,
	);

	if (response.status === 503) {
		console.log('Auth is not configured — benchmark without a session.');
		return undefined;
	}

	if (!response.ok) {
		throw new Error(`Sign-in failed (${response.status}): check ORBITARR_AUTH_PASSWORD.`);
	}

	const cookie = response.headers.getSetCookie?.() ?? [];
	const session = cookie.find((value) => value.startsWith('orbitarr_session='));
	if (!session) {
		throw new Error('Sign-in succeeded but the session cookie is missing.');
	}

	return session.split(';')[0];
}

async function measurePage(
	baseUrl: string,
	path: string,
	timeoutMs: number,
	cookie?: string,
): Promise<PageResult> {
	const url = `${baseUrl}${path}`;
	const started = performance.now();
	let ttfbMs = 0;
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);

	try {
		const response = await fetch(url, {
			redirect: 'follow',
			headers: cookie ? { cookie } : undefined,
			signal: controller.signal,
		});

		ttfbMs = performance.now() - started;
		const body = await response.text();
		const totalMs = performance.now() - started;
		const status = response.status;

		return {
			path,
			status,
			ok: response.ok,
			redirected: toPath(response.url, baseUrl) !== path,
			finalUrl: toPath(response.url, baseUrl),
			ttfbMs: Math.round(ttfbMs),
			totalMs: Math.round(totalMs),
			sizeBytes: Buffer.byteLength(body, 'utf8'),
			timeout: false,
			serverError5xx: status >= 500 && status < 600,
		};
	} catch (error) {
		const timeout = isTimeoutError(error);
		return {
			path,
			status: 0,
			ok: false,
			redirected: false,
			finalUrl: path,
			ttfbMs: Math.round(ttfbMs || performance.now() - started),
			totalMs: Math.round(performance.now() - started),
			sizeBytes: 0,
			timeout,
			serverError5xx: false,
			error: sanitizeErrorMessage(error),
		};
	} finally {
		clearTimeout(timer);
	}
}

function percentile(sortedAsc: number[], p: number): number {
	const count = sortedAsc.length;
	if (count === 0) {
		return 0;
	}
	const rank = Math.ceil((p / 100) * count) - 1;
	return sortedAsc[Math.min(Math.max(rank, 0), count - 1)];
}

function buildTimingStats(values: number[]): TimingStats {
	if (values.length === 0) {
		return { min: 0, avg: 0, max: 0, p50: 0, p95: 0, p99: 0 };
	}

	const sorted = [...values].sort((left, right) => left - right);
	return {
		min: sorted[0],
		avg: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length),
		max: sorted[sorted.length - 1],
		p50: percentile(sorted, 50),
		p95: percentile(sorted, 95),
		p99: percentile(sorted, 99),
	};
}

function countRunMetrics(results: PageResult[]) {
	let errors = 0;
	let timeouts = 0;
	let serverErrors5xx = 0;

	for (const row of results) {
		if (row.error) {
			errors += 1;
		}
		if (row.timeout) {
			timeouts += 1;
		}
		if (row.serverError5xx) {
			serverErrors5xx += 1;
		}
	}

	return { errors, timeouts, serverErrors5xx };
}

function summarize(path: string, results: PageResult[]): PageSummary {
	const successful = results.filter((row) => !row.error);
	const ttfb = successful.map((row) => row.ttfbMs);
	const total = successful.map((row) => row.totalMs);
	const last = results.at(-1);
	const metrics = countRunMetrics(results);

	if (successful.length === 0) {
		return {
			path,
			status: last?.status ?? 0,
			ok: false,
			runs: results.length,
			ttfbMs: buildTimingStats([]),
			totalMs: buildTimingStats([]),
			sizeBytes: 0,
			errors: metrics.errors,
			timeouts: metrics.timeouts,
			serverErrors5xx: metrics.serverErrors5xx,
			error: last?.error ?? 'No successful measurement',
		};
	}

	return {
		path,
		status: last?.status ?? successful[0].status,
		ok: successful.every((row) => row.ok),
		runs: results.length,
		ttfbMs: buildTimingStats(ttfb),
		totalMs: buildTimingStats(total),
		sizeBytes: last?.sizeBytes ?? successful[0].sizeBytes,
		errors: metrics.errors,
		timeouts: metrics.timeouts,
		serverErrors5xx: metrics.serverErrors5xx,
		error: last?.error,
	};
}

async function runWithConcurrency<T>(
	count: number,
	concurrency: number,
	task: () => Promise<T>,
): Promise<T[]> {
	const results: T[] = [];
	let nextIndex = 0;

	async function worker() {
		while (nextIndex < count) {
			nextIndex += 1;
			results.push(await task());
		}
	}

	const workerCount = Math.min(concurrency, count);
	await Promise.all(Array.from({ length: workerCount }, () => worker()));
	return results;
}

function formatMs(value: number): string {
	return `${value} ms`;
}

function formatSize(bytes: number): string {
	if (bytes < 1024) {
		return `${bytes} o`;
	}
	return `${(bytes / 1024).toFixed(1)} Ko`;
}

function formatIssueCounts(page: PageSummary): string {
	const parts: string[] = [];
	if (page.errors > 0) {
		parts.push(`${page.errors} err`);
	}
	if (page.timeouts > 0) {
		parts.push(`${page.timeouts} timeout`);
	}
	if (page.serverErrors5xx > 0) {
		parts.push(`${page.serverErrors5xx} 5xx`);
	}
	return parts.length > 0 ? ` [${parts.join(', ')}]` : '';
}

function printTable(report: BenchmarkReport, outputPath: string) {
	const headers = ['Page', 'Statut', 'TTFB (moy)', 'Total (moy)', 'Taille', 'Erreur'];
	const rows = report.pages.map((page) => [
		page.path,
		String(page.status),
		formatMs(page.ttfbMs.avg),
		formatMs(page.totalMs.avg),
		formatSize(page.sizeBytes),
		page.error ?? (page.ok ? '—' : 'failed'),
	]);

	const widths = headers.map((header, index) =>
		Math.max(header.length, ...rows.map((row) => row[index].length)),
	);

	const line = (cells: string[]) => cells.map((cell, index) => cell.padEnd(widths[index])).join('  ');

	console.log('\nResults (times in milliseconds)\n');
	console.log(line(headers));
	console.log(widths.map((width) => '-'.repeat(width)).join('  '));
	for (const row of rows) {
		console.log(line(row));
	}

	console.log(`\nRapport JSON : ${outputPath}`);
	console.log(`Measured at: ${report.measuredAt}`);
	console.log(`URL : ${report.baseUrl}`);
	console.log(`Runs par page : ${report.runsPerPage}`);
	console.log(`Concurrence par page : ${report.concurrency}`);
	console.log(`Timeout HTTP : ${report.timeoutMs} ms`);
	console.log(`Routes dynamiques maximales : ${report.maxDynamicRoutes}`);
	console.log(
		`Totaux — erreurs : ${report.totals.errors}, timeouts : ${report.totals.timeouts}, 5xx : ${report.totals.serverErrors5xx}`,
	);
}

async function discoverDynamicRoutes(
	baseUrl: string,
	timeoutMs: number,
	cookie?: string,
): Promise<string[]> {
	const discovered = new Set<string>();
	const seeds = ['/', '/talent', '/library', '/movies', '/series', '/trending/movies', '/trending/series'];

	for (const seed of seeds) {
		try {
			const response = await fetchWithTimeout(
				`${baseUrl}${seed}`,
				{
					headers: cookie ? { cookie } : undefined,
				},
				timeoutMs,
			);
			if (!response.ok) {
				continue;
			}
			const html = await response.text();
			for (const link of extractLinks(html, baseUrl)) {
				discovered.add(link);
			}
		} catch {
			// Ignore discovery errors for individual seeds.
		}
	}

	return [...discovered].sort();
}

function selectDynamicRoutes(routes: string[], limit: number): string[] {
	const groups = DYNAMIC_ROUTE_PATTERNS.map((pattern) =>
		routes.filter((route) => pattern.test(route.split('?')[0] ?? route)),
	);
	const selected: string[] = [];
	for (let index = 0; selected.length < limit; index += 1) {
		let added = false;
		for (const group of groups) {
			const route = group[index];
			if (route && selected.length < limit) {
				selected.push(route);
				added = true;
			}
		}
		if (!added) break;
	}
	return selected;
}

function buildReportTotals(pages: PageSummary[]): BenchmarkReport['totals'] {
	return pages.reduce(
		(totals, page) => ({
			errors: totals.errors + page.errors,
			timeouts: totals.timeouts + page.timeouts,
			serverErrors5xx: totals.serverErrors5xx + page.serverErrors5xx,
		}),
		{ errors: 0, timeouts: 0, serverErrors5xx: 0 },
	);
}

async function main() {
	const { url, password, runs, concurrency, timeoutMs, maxDynamicRoutes, output } = parseArgs(
		process.argv.slice(2),
	);

	if (!url) {
		printHelp();
		console.error('\nErreur : --url ou ORBITARR_BENCHMARK_URL est requis.');
		process.exit(1);
	}

	const baseUrl = normalizeBaseUrl(url);

	console.log(`Benchmark Orbitarr → ${baseUrl}`);
	console.log(`Measurements per page: ${runs}`);
	console.log(`Concurrence par page : ${concurrency}`);
	console.log(`Timeout HTTP : ${timeoutMs} ms`);

	const cookie = password ? await login(baseUrl, password, timeoutMs) : undefined;
	if (password && !cookie) {
		console.log('Benchmark password was provided but there is no session (auth disabled).');
	}

	const staticSet = new Set<string>(STATIC_ROUTES);
	const discoveredDynamicRoutes = await discoverDynamicRoutes(baseUrl, timeoutMs, cookie);
	const dynamicRoutes = selectDynamicRoutes(discoveredDynamicRoutes, maxDynamicRoutes);
	const allRoutes = [...STATIC_ROUTES, ...dynamicRoutes.filter((path) => !staticSet.has(path))];

	console.log(`Pages statiques : ${STATIC_ROUTES.length}`);
	console.log(`Dynamic pages discovered: ${dynamicRoutes.length}`);
	console.log(`Total : ${allRoutes.length}\n`);

	const pages: PageSummary[] = [];

	for (const path of allRoutes) {
		process.stdout.write(`→ ${path} ... `);
		const results = await runWithConcurrency(runs, concurrency, () =>
			measurePage(baseUrl, path, timeoutMs, cookie),
		);
		const summary = summarize(path, results);
		pages.push(summary);
		console.log(
			`${formatMs(summary.totalMs.avg)} (TTFB ${formatMs(summary.ttfbMs.avg)}, p95 ${formatMs(summary.totalMs.p95)})${formatIssueCounts(summary)}`,
		);
	}

	const report: BenchmarkReport = {
		baseUrl,
		measuredAt: new Date().toISOString(),
		runsPerPage: runs,
		concurrency,
		timeoutMs,
		maxDynamicRoutes,
		pages,
		totals: buildReportTotals(pages),
	};

	process.env.ORBITARR_BENCHMARK_OUTPUT = output;
	const { writeFile } = await import('node:fs/promises');
	await writeFile(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

	printTable(report, output);
}

main().catch((error) => {
	console.error(sanitizeErrorMessage(error));
	process.exit(1);
});
