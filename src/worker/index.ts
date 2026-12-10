import { releaseJob } from '../lib/jobs/runner';
import { runSyncTick } from '../lib/jobs/tick';
import { logger } from '../lib/server/logger';
import { writeHeartbeat } from '../runtime/health';
import { runWorkerLoop } from './loop';

const busyMs = 60_000;
const idleMs = 180_000;
/** Time the job in progress gets to finish after a stop request, before it is handed back. */
const DRAIN_MS = 20_000;
const service = 'orbitarr-worker';

const stop = new AbortController();
let runningJobId: string | null = null;

function requestStop(): void {
	if (stop.signal.aborted) return;
	logger.info({ service }, 'Worker stopping');
	stop.abort();
	setTimeout(() => {
		void (runningJobId ? releaseJob(runningJobId) : Promise.resolve())
			.catch((error) => logger.error({ err: error, service }, 'Could not hand the job back'))
			.finally(() => process.exit(0));
	}, DRAIN_MS).unref();
}
process.once('SIGTERM', requestStop);
process.once('SIGINT', requestStop);

logger.info({ service }, 'Worker started');
await runWorkerLoop({
	signal: stop.signal,
	tick: () =>
		runSyncTick({
			source: 'worker',
			signal: stop.signal,
			onJob: (jobId) => {
				runningJobId = jobId;
				writeHeartbeat();
			},
		}),
	beat: () => writeHeartbeat(),
	onError: (error) => logger.error({ err: error, service }, 'Local sync tick failed'),
	idleMs,
	busyMs,
});
logger.info({ service }, 'Worker stopped');
process.exit(0);
