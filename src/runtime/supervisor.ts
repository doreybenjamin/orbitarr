/**
 * Runs the web server and the worker side by side in one container. The two live and die
 * together: if one exits on its own, the other is stopped and the container fails, so Docker's
 * restart policy brings both back.
 */
export type Child = {
	kill(signal: NodeJS.Signals): boolean;
	on(event: 'exit', listener: (code: number | null, signal: NodeJS.Signals | null) => void): unknown;
	on(event: 'error', listener: (error: Error) => void): unknown;
};

export type Service = { name: string; start: () => Child };

export async function supervise(options: {
	services: Service[];
	/** Aborted when the container is asked to stop. */
	stop: AbortSignal;
	/** Time a service gets to stop before it is killed. */
	graceMs: number;
	log: (message: string) => void;
}): Promise<number> {
	const { services, stop, graceMs, log } = options;
	let failed = false;
	let stopping = false;
	const running = new Map<string, Child>();

	return new Promise((resolve) => {
		let killTimer: NodeJS.Timeout | undefined;

		const stopAll = () => {
			if (stopping) return;
			stopping = true;
			for (const child of running.values()) child.kill('SIGTERM');
			killTimer = setTimeout(() => {
				for (const [name, child] of running) {
					log(`${name} did not stop in time, killing it`);
					child.kill('SIGKILL');
				}
			}, graceMs);
		};

		const gone = (name: string, reason: string) => {
			if (!running.delete(name)) return;
			if (!stopping) {
				failed = true;
				log(`${name} exited unexpectedly (${reason}), stopping the others`);
				stopAll();
			}
			if (running.size === 0) {
				clearTimeout(killTimer);
				resolve(failed ? 1 : 0);
			}
		};

		for (const service of services) {
			const child = service.start();
			running.set(service.name, child);
			child.on('exit', (code, signal) => gone(service.name, signal ?? `code ${code}`));
			child.on('error', (error) => gone(service.name, error.message));
		}

		if (stop.aborted) stopAll();
		else stop.addEventListener('abort', stopAll, { once: true });
	});
}
