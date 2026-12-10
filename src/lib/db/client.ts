import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { requireDatabaseUrl } from '../server/env';
import { logger } from '../server/logger';
import * as schema from './schema';

type Sql = ReturnType<typeof postgres>;
type Db = ReturnType<typeof drizzle<typeof schema>>;

const globalForDb = globalThis as typeof globalThis & {
	orbitarrSql?: Sql;
	orbitarrDb?: Db;
	orbitarrDbQueue?: Promise<void>;
};

const STATEMENT_TIMEOUT_MS = 3_000;
const SLOW_QUERY_MS = 500;
const QUEUE_WAIT_TIMEOUT_MS = STATEMENT_TIMEOUT_MS + 1_000;

export type DatabaseErrorCategory =
	| 'timeout'
	| 'connection'
	| 'transaction'
	| 'constraint'
	| 'unexpected';

export class DatabaseOperationError extends Error {
	readonly category: DatabaseErrorCategory;
	readonly operation: string;
	readonly sqlState?: string;

	constructor(operation: string, category: DatabaseErrorCategory, sqlState?: string) {
		super(
			category === 'timeout'
				? 'Database operation timed out'
				: category === 'connection'
					? 'Database connection is unavailable'
					: 'Database operation failed',
		);
		this.name = 'DatabaseOperationError';
		this.operation = operation;
		this.category = category;
		this.sqlState = sqlState;
	}
}

function errorRecord(error: unknown): Record<string, unknown> | null {
	return typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : null;
}

export function databaseSqlState(error: unknown): string | undefined {
	let current: unknown = error;
	for (let depth = 0; depth < 4; depth += 1) {
		const record = errorRecord(current);
		if (!record) return undefined;
		if (typeof record.code === 'string') return record.code;
		current = record.cause;
	}
	return undefined;
}

export function classifyDatabaseError(error: unknown): DatabaseErrorCategory {
	const sqlState = databaseSqlState(error);
	if (sqlState === '57014') return 'timeout';
	if (sqlState?.startsWith('08')) return 'connection';
	if (sqlState?.startsWith('40')) return 'transaction';
	if (sqlState?.startsWith('23')) return 'constraint';
	return 'unexpected';
}

export function resolvePoolMax(): number {
	const configured = Number(process.env.DB_POOL_MAX);
	return Number.isInteger(configured) && configured > 0 ? Math.min(configured, 10) : 1;
}

function createSql(): Sql {
	const baseUrl = requireDatabaseUrl();
	// Set the timeout as a startup option too, so it also holds behind a connection pooler.
	const url = withStatementTimeout(baseUrl, STATEMENT_TIMEOUT_MS);
	return postgres(url, {
		// Small pool by default; raise it with DB_POOL_MAX.
		max: resolvePoolMax(),
		prepare: false,
		idle_timeout: 20,
		max_lifetime: 60 * 30,
		connect_timeout: 5,
		connection: {
			application_name: 'orbitarr',
			statement_timeout: STATEMENT_TIMEOUT_MS,
			lock_timeout: 2_000,
		},
	});
}

function withStatementTimeout(databaseUrl: string, ms: number): string {
	try {
		const schemeMatch = databaseUrl.match(/^(postgres(?:ql)?:)/i);
		const scheme = schemeMatch?.[1] ?? 'postgres:';
		const parsed = new URL(databaseUrl.replace(/^postgres(ql)?:/i, 'https:'));
		const existing = parsed.searchParams.get('options') ?? '';
		if (/statement_timeout/i.test(existing)) {
			return databaseUrl;
		}
		const flag = `-c statement_timeout=${ms}`;
		parsed.searchParams.set('options', existing ? `${existing} ${flag}` : flag);
		return `${scheme}${parsed.href.slice('https:'.length)}`;
	} catch {
		return databaseUrl;
	}
}

export function getDb(): Db {
	if (!globalForDb.orbitarrDb || !globalForDb.orbitarrSql) {
		globalForDb.orbitarrSql = createSql();
		globalForDb.orbitarrDb = drizzle(globalForDb.orbitarrSql, { schema });
	}
	return globalForDb.orbitarrDb;
}

async function acquireDatabaseSlot(operation: string): Promise<() => void> {
	const predecessor = globalForDb.orbitarrDbQueue ?? Promise.resolve();
	let release = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	globalForDb.orbitarrDbQueue = predecessor.catch(() => {}).then(() => gate);

	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		await Promise.race([
			predecessor.catch(() => {}),
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => {
					release();
					reject(new DatabaseOperationError(operation, 'timeout'));
				}, QUEUE_WAIT_TIMEOUT_MS);
			}),
		]);
		return release;
	} finally {
		if (timer) clearTimeout(timer);
	}
}

export async function runDbOperation<T>(
	operation: string,
	run: (db: Db) => PromiseLike<T>,
	context: Record<string, string | number | boolean | null | undefined> = {},
): Promise<T> {
	const started = performance.now();
	let release: (() => void) | undefined;
	try {
		release = await acquireDatabaseSlot(operation);
		const result = await run(getDb());
		const durationMs = Math.round(performance.now() - started);
		const details = { ...context, event: 'db_operation', operation, durationMs };
		if (durationMs >= SLOW_QUERY_MS) {
			logger.warn(details, 'slow database operation');
		} else {
			logger.debug(details, 'database operation completed');
		}
		return result;
	} catch (error) {
		if (error instanceof DatabaseOperationError) {
			logger.warn(
				{
					...context,
					event: 'db_operation',
					operation,
					durationMs: Math.round(performance.now() - started),
					category: error.category,
					sqlState: error.sqlState,
				},
				'database operation rejected',
			);
			throw error;
		}
		const durationMs = Math.round(performance.now() - started);
		const sqlState = databaseSqlState(error);
		const category = classifyDatabaseError(error);
		logger.error(
			{
				...context,
				event: 'db_operation',
				operation,
				durationMs,
				category,
				sqlState,
				errorName: error instanceof Error ? error.name : typeof error,
			},
			'database operation failed',
		);
		throw new DatabaseOperationError(operation, category, sqlState);
	} finally {
		release?.();
	}
}

const hot = import.meta.hot;
if (hot) {
	hot.dispose(() => {
		const sql = globalForDb.orbitarrSql;
		globalForDb.orbitarrSql = undefined;
		globalForDb.orbitarrDb = undefined;
		globalForDb.orbitarrDbQueue = undefined;
		void sql?.end({ timeout: 2 });
	});
}
