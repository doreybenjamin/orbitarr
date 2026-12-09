import type { APIRoute } from 'astro';
import { recordActivity } from '../../../../lib/activity';
import { handleRouteError, jsonError } from '../../../../lib/server/api';
import { env } from '../../../../lib/server/env';
import {
	loadTmdbCredentialStatus,
	saveTmdbCredentials,
} from '../../../../lib/settings/service-credentials';

export const prerender = false;

const MAX_SECRET_LENGTH = 500;

function optionalSecret(value: unknown): string | undefined {
	if (typeof value !== 'string') {
		return undefined;
	}
	const trimmed = value.trim();
	if (!trimmed) {
		return undefined;
	}
	if (trimmed.length > MAX_SECRET_LENGTH) {
		throw new Error('Credential is too long');
	}
	return trimmed;
}

export const GET: APIRoute = async () => {
	try {
		const status = await loadTmdbCredentialStatus();
		return Response.json(status);
	} catch (error) {
		return handleRouteError(error);
	}
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const body = (await request.json().catch(() => null)) as {
			accessToken?: unknown;
			apiKey?: unknown;
			clearAccessToken?: unknown;
			clearApiKey?: unknown;
		} | null;
		const accessToken = optionalSecret(body?.accessToken);
		const apiKey = optionalSecret(body?.apiKey);
		const clearAccessToken = body?.clearAccessToken === true;
		const clearApiKey = body?.clearApiKey === true;
		if (!accessToken && !apiKey && !clearAccessToken && !clearApiKey) {
			return jsonError('Nothing to save', 400);
		}
		if (accessToken && env.tmdbAccessToken) {
			return jsonError('TMDB_ACCESS_TOKEN is defined by environment', 409);
		}
		if (apiKey && env.tmdbApiKey) {
			return jsonError('TMDB_API_KEY is defined by environment', 409);
		}
		await saveTmdbCredentials({ accessToken, apiKey, clearAccessToken, clearApiKey });
		await recordActivity({
			action: 'tmdb_credentials_set',
			entityType: 'settings',
			entityId: 'household',
			detail: {
				accessToken: Boolean(accessToken),
				apiKey: Boolean(apiKey),
				clearAccessToken,
				clearApiKey,
			},
		});
		return Response.json(await loadTmdbCredentialStatus());
	} catch (error) {
		return handleRouteError(error);
	}
};
