import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { updateArrMediaSettings } from '../../../lib/arr/mutate';
import { getDb } from '../../../lib/db/client';
import { media } from '../../../lib/db/schema';
import { asPositiveInteger, asStringArray, isUuid } from '../../../lib/parse';
import { handleRouteError, jsonError } from '../../../lib/server/api';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	const body = (await request.json().catch(() => null)) as {
		tmdbId?: unknown;
		type?: unknown;
		qualityProfileId?: unknown;
		tagIds?: unknown;
	} | null;

	const qualityProfileId =
		typeof body?.qualityProfileId === 'string' && isUuid(body.qualityProfileId)
			? body.qualityProfileId
			: null;
	const tmdbId = asPositiveInteger(body?.tmdbId);
	const type = body?.type === 'movie' || body?.type === 'series' ? body.type : null;
	const tagIds = asStringArray(body?.tagIds ?? []);
	if (!qualityProfileId || !tmdbId || !type) {
		return jsonError('type, tmdbId, and qualityProfileId are required', 400);
	}
	if (!tagIds || tagIds.some((id) => !isUuid(id))) {
		return jsonError('tagIds must be UUIDs', 400);
	}

	try {
		const [item] = await getDb()
			.select()
			.from(media)
			.where(and(eq(media.type, type), eq(media.tmdbId, tmdbId)))
			.limit(1);
		if (!item) {
			return jsonError('Title is not in the local cache', 404);
		}

		await updateArrMediaSettings(item.id, { qualityProfileId, tagIds });
		return Response.json({ ok: true, result: 'updated', type: item.type });
	} catch (error) {
		return handleRouteError(error);
	}
};
