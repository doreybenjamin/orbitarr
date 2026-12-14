import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
	classifyDatabaseError,
	databaseSqlState,
	DatabaseOperationError,
	resolvePoolMax,
} from './client';

const originalPoolMax = process.env.DB_POOL_MAX;

afterEach(() => {
	if (originalPoolMax === undefined) delete process.env.DB_POOL_MAX;
	else process.env.DB_POOL_MAX = originalPoolMax;
});

describe('database error classification', () => {
	it('reads a nested postgres SQLSTATE without exposing the wrapped message', () => {
		const error = new Error('Failed query', { cause: { code: '57014' } });
		assert.equal(databaseSqlState(error), '57014');
		assert.equal(classifyDatabaseError(error), 'timeout');
	});

	it('distinguishes connection, transaction, constraint, and unexpected errors', () => {
		assert.equal(classifyDatabaseError({ code: '08006' }), 'connection');
		assert.equal(classifyDatabaseError({ code: '40001' }), 'transaction');
		assert.equal(classifyDatabaseError({ code: '23505' }), 'constraint');
		assert.equal(classifyDatabaseError(new Error('boom')), 'unexpected');
	});

	it('uses a safe public error message', () => {
		const error = new DatabaseOperationError('catalog.rows', 'connection', '08006');
		assert.equal(error.message, 'Database connection is unavailable');
		assert.equal(error.operation, 'catalog.rows');
	});
});

describe('resolvePoolMax', () => {
	it('bounds an explicit local pool and rejects invalid values', () => {
		delete process.env.DB_POOL_MAX;
		assert.equal(resolvePoolMax(), 1);
		process.env.DB_POOL_MAX = '20';
		assert.equal(resolvePoolMax(), 10);
		process.env.DB_POOL_MAX = 'invalid';
		assert.equal(resolvePoolMax(), 1);
	});
});
