import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import { supervise, type Child } from './supervisor';

class FakeChild extends EventEmitter implements Child {
	signals: string[] = [];
	constructor(private readonly stopsOn: string[] = ['SIGTERM', 'SIGKILL']) {
		super();
	}
	kill(signal: NodeJS.Signals): boolean {
		this.signals.push(signal);
		if (this.stopsOn.includes(signal)) queueMicrotask(() => this.emit('exit', 0, null));
		return true;
	}
}

function run(children: Record<string, FakeChild>, stop = new AbortController()) {
	const logs: string[] = [];
	const done = supervise({
		services: Object.keys(children).map((name) => ({ name, start: () => children[name] })),
		stop: stop.signal,
		graceMs: 20,
		log: (message) => logs.push(message),
	});
	return { done, stop, logs };
}

describe('supervise', () => {
	it('stops the other service and fails when one exits on its own', async () => {
		const web = new FakeChild();
		const worker = new FakeChild();
		const { done, logs } = run({ web, worker });
		worker.emit('exit', 0, null);

		assert.equal(await done, 1);
		assert.deepEqual(web.signals, ['SIGTERM']);
		assert.deepEqual(worker.signals, []);
		assert.ok(logs.some((line) => line.includes('worker exited unexpectedly')));
	});

	it('forwards a stop request to every service and succeeds', async () => {
		const web = new FakeChild();
		const worker = new FakeChild();
		const { done, stop } = run({ web, worker });
		stop.abort();

		assert.equal(await done, 0);
		assert.deepEqual(web.signals, ['SIGTERM']);
		assert.deepEqual(worker.signals, ['SIGTERM']);
	});

	it('kills a service that ignores the stop request', async () => {
		const stuck = new FakeChild(['SIGKILL']);
		const { done, stop } = run({ web: stuck });
		stop.abort();

		assert.equal(await done, 0);
		assert.deepEqual(stuck.signals, ['SIGTERM', 'SIGKILL']);
	});

	it('treats a service that cannot be started as a failure', async () => {
		const web = new FakeChild();
		const broken = new FakeChild();
		const { done } = run({ web, worker: broken });
		broken.emit('error', new Error('spawn ENOENT'));

		assert.equal(await done, 1);
		assert.deepEqual(web.signals, ['SIGTERM']);
	});
});
