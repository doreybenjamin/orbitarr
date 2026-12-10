import { ArrError } from '../arr/http';
import { DatabaseOperationError } from '../db/client';
import { JobError } from '../jobs/errors';
import { TmdbError } from '../tmdb/client';
import { logger } from './logger';

export function jsonError(message: string, status: number): Response {
	return Response.json({ error: message }, { status });
}

export function handleRouteError(error: unknown): Response {
	if (error instanceof JobError) {
		return jsonError(error.message, error.status >= 400 && error.status < 600 ? error.status : 400);
	}
	if (error instanceof ArrError) {
		return jsonError(error.message, error.status >= 400 && error.status < 600 ? error.status : 502);
	}
	if (error instanceof TmdbError) {
		return jsonError(error.message, error.status >= 400 && error.status < 600 ? error.status : 502);
	}
	if (error instanceof DatabaseOperationError) {
		logger.error({ err: error }, 'Database operation failed in route');
		return jsonError(
			error.category === 'timeout' ? 'Database request timed out' : 'Database is temporarily unavailable',
			error.category === 'timeout' ? 504 : 503,
		);
	}
	if (error instanceof Error && /DATABASE_URL|ORBITARR_ENCRYPTION_KEY|ORBITARR_AUTH|TMDB_ACCESS_TOKEN|TMDB_API_KEY/.test(error.message)) {
		return jsonError(error.message, 503);
	}
	logger.error({ err: error }, 'Unexpected route error');
	return jsonError('Unexpected server error', 500);
}

export function parseArrType(value: string | undefined): 'radarr' | 'sonarr' | null {
	if (value === 'radarr' || value === 'sonarr') {
		return value;
	}
	return null;
}
