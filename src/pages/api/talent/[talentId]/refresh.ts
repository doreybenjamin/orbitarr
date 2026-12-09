import type { APIRoute } from 'astro';
import { handleRouteError, jsonError } from '../../../../lib/server/api';
import { isUuid } from '../../../../lib/parse';
import { FollowValidationError, requestTalentRefresh } from '../../../../lib/talent/service';

export const prerender = false;

export const POST: APIRoute = async ({ params }) => {
	const talentId = params.talentId;
	if (!talentId || !isUuid(talentId)) {
		return jsonError('Invalid talent id', 400);
	}
	try {
		const result = await requestTalentRefresh(talentId);
		if (!result) {
			return jsonError('Talent not found', 404);
		}
		return Response.json({ ok: true, pending: result.pending });
	} catch (error) {
		if (error instanceof FollowValidationError) {
			return jsonError(error.message, 400);
		}
		return handleRouteError(error);
	}
};
