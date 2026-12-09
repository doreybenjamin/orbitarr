import type { APIRoute } from 'astro';
import { handleRouteError } from '../../../lib/server/api';
import { runSyncTick, SERVERLESS_SYNC_BUDGET_MS } from '../../../lib/jobs/tick';

export const prerender = false;

export const POST: APIRoute = async () => {
	try {
		const result = await runSyncTick({
			source: 'manual',
			budgetMs: SERVERLESS_SYNC_BUDGET_MS,
			forceArrSync: true,
		});
		return Response.json({ ok: true, ...result });
	} catch (error) {
		return handleRouteError(error);
	}
};
