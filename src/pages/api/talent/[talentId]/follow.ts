import type { APIRoute } from 'astro';
import { handleRouteError, jsonError } from '../../../../lib/server/api';
import { isUuid } from '../../../../lib/parse';
import {
	FollowValidationError,
	parseFollowPatch,
	unfollowTalent,
	updateFollow,
} from '../../../../lib/talent/service';

export const prerender = false;

export const PATCH: APIRoute = async ({ params, request }) => {
	const talentId = params.talentId;
	if (!talentId || !isUuid(talentId)) {
		return jsonError('Invalid talent id', 400);
	}
	try {
		const patch = parseFollowPatch(await request.json().catch(() => null));
		const follow = await updateFollow(talentId, patch);
		if (!follow) {
			return jsonError('Follow not found', 404);
		}
		return Response.json({
			follow: {
				id: follow.id,
				followMovies: follow.followMovies,
				followSeries: follow.followSeries,
				automationEnabled: follow.automationEnabled,
				automationRoleTypes: follow.automationRoleTypes,
				selectedMovieQualityProfileId: follow.selectedMovieQualityProfileId,
				selectedSeriesQualityProfileId: follow.selectedSeriesQualityProfileId,
				selectedMovieTagIds: follow.selectedMovieTagIds,
				selectedSeriesTagIds: follow.selectedSeriesTagIds,
				recommendedMovieQualityProfileId: follow.recommendedMovieQualityProfileId,
				recommendedSeriesQualityProfileId: follow.recommendedSeriesQualityProfileId,
			},
		});
	} catch (error) {
		if (error instanceof FollowValidationError) {
			return jsonError(error.message, 400);
		}
		return handleRouteError(error);
	}
};

export const DELETE: APIRoute = async ({ params }) => {
	const talentId = params.talentId;
	if (!talentId || !isUuid(talentId)) {
		return jsonError('Invalid talent id', 400);
	}
	try {
		const removed = await unfollowTalent(talentId);
		if (!removed) {
			return jsonError('Follow not found', 404);
		}
		return Response.json({ ok: true });
	} catch (error) {
		return handleRouteError(error);
	}
};
