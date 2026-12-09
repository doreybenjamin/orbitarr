import { logger } from '../lib/server/logger';
import { runSyncTick } from '../lib/jobs/tick';

const heartbeatMs = 60_000;

async function loop(): Promise<void> {
	while (true) {
		let processed = 0;
		try {
			const result = await runSyncTick({ source: 'worker' });
			processed = result.processed;
		} catch (error) {
			logger.error({ err: error, service: 'orbitarr-worker' }, 'Local sync tick failed');
		}
		const sleepMs = processed === 0 ? 180_000 : heartbeatMs;
		await new Promise((resolve) => setTimeout(resolve, sleepMs));
	}
}

logger.info({ service: 'orbitarr-worker' }, 'Worker started');
void loop();
