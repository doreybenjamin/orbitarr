import { setTimeout as sleep } from 'node:timers/promises';

export async function runWorkerLoop(options: {
	signal: AbortSignal;
	tick: () => Promise<{ processed: number }>;
	/** Called whenever the loop makes progress, for the health check. */
	beat: () => void;
	onError: (error: unknown) => void;
	idleMs: number;
	busyMs: number;
}): Promise<void> {
	const { signal, tick, beat, onError, idleMs, busyMs } = options;
	beat();
	while (!signal.aborted) {
		let processed = 0;
		try {
			processed = (await tick()).processed;
		} catch (error) {
			onError(error);
		}
		beat();
		// Rejects only when the signal aborts, which the loop condition handles.
		await sleep(processed === 0 ? idleMs : busyMs, undefined, { signal }).catch(() => {});
	}
}
