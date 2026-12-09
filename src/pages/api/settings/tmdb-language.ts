import type { APIRoute } from 'astro';
import { recordActivity } from '../../../lib/activity';
import { jsonError, handleRouteError } from '../../../lib/server/api';
import { saveTmdbLanguage } from '../../../lib/settings/tmdb-language';
import { isTmdbContentLanguage } from '../../../lib/tmdb/language';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	try {
		const body = (await request.json().catch(() => null)) as { language?: unknown } | null;
		const language = typeof body?.language === 'string' ? body.language : '';
		if (!isTmdbContentLanguage(language)) {
			return jsonError('Unsupported TMDB language', 400);
		}
		await saveTmdbLanguage(language);
		await recordActivity({
			action: 'tmdb_language_set',
			entityType: 'settings',
			entityId: 'household',
			detail: { language },
		});
		return Response.json({ ok: true, language });
	} catch (error) {
		return handleRouteError(error);
	}
};
