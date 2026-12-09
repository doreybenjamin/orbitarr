import type { APIRoute } from 'astro';
import { getTalentByTmdbId } from '../../../lib/query/catalog';
import { handleRouteError, jsonError } from '../../../lib/server/api';
import { enqueueTalentSyncIfNeeded } from '../../../lib/talent/filmography';
import { upsertTalentFromPerson } from '../../../lib/talent/service';
import { tmdb } from '../../../lib/tmdb/client';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	if (!await tmdb.isConfigured()) {
		return jsonError('TMDB_ACCESS_TOKEN is not configured', 503);
	}
	const body = (await request.json().catch(() => null)) as { tmdbId?: unknown } | null;
	const tmdbId = Number(body?.tmdbId);
	if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
		return jsonError('Invalid TMDb talent id', 400);
	}

	try {
		let talent = await getTalentByTmdbId(tmdbId);
		if (!talent) {
			const person = await tmdb.personDetails(tmdbId);
			if (person.id !== tmdbId) {
				return jsonError('TMDb returned a different person', 502);
			}
			talent = await upsertTalentFromPerson(person);
		}
		await enqueueTalentSyncIfNeeded(talent);
		return Response.json({ url: `/talent/${tmdbId}` });
	} catch (error) {
		return handleRouteError(error);
	}
};
