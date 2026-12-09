import type { APIRoute } from 'astro';
import { ArrError } from '../../../lib/arr/http';
import {
	getArrInstance,
	listLocalQualityProfiles,
	listLocalTags,
	upsertArrInstance,
} from '../../../lib/arr/service';
import { handleRouteError, jsonError, parseArrType } from '../../../lib/server/api';

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
	const type = parseArrType(params.type);
	if (!type) {
		return jsonError('Unknown Arr type', 404);
	}

	try {
		const instance = await getArrInstance(type);
		if (!instance) {
			return Response.json({ instance: null, qualityProfiles: [], tags: [] });
		}
		const [qualityProfiles, tags] = await Promise.all([
			listLocalQualityProfiles(type),
			listLocalTags(type),
		]);
		return Response.json({ instance, qualityProfiles, tags });
	} catch (error) {
		return handleRouteError(error);
	}
};

export const POST: APIRoute = async ({ params, request }) => {
	const type = parseArrType(params.type);
	if (!type) {
		return jsonError('Unknown Arr type', 404);
	}

	const body = (await request.json().catch(() => null)) as {
		name?: string;
		baseUrl?: string;
		apiKey?: string;
		defaultRootFolderPath?: string | null;
		enabled?: boolean;
	} | null;

	if (!body?.name?.trim() || !body.baseUrl?.trim()) {
		return jsonError('Name and URL are required', 400);
	}

	try {
		const instance = await upsertArrInstance({
			type,
			name: body.name,
			baseUrl: body.baseUrl,
			apiKey: body.apiKey?.trim() || undefined,
			defaultRootFolderPath: body.defaultRootFolderPath?.trim() || null,
			enabled: body.enabled,
		});
		return Response.json({ instance });
	} catch (error) {
		if (error instanceof ArrError) {
			return jsonError(error.message, error.status);
		}
		return handleRouteError(error);
	}
};
