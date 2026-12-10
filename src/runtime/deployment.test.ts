import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');
const { version } = JSON.parse(read('package.json')) as { version: string };

describe('published deployment', () => {
	it('pulls the latest image, without building it', () => {
		const compose = read('docker-compose.yml');
		assert.ok(compose.includes(`ghcr.io/doreybenjamin/orbitarr:\${ORBITARR_VERSION:-latest}`));
		assert.doesNotMatch(compose, /^\s+build:/m);
	});

	it('publishes the port on this machine only, unless told otherwise', () => {
		// Whoever reaches a fresh installation first chooses the password.
		assert.ok(read('docker-compose.yml').includes('"${ORBITARR_BIND:-127.0.0.1}:${ORBITARR_PORT:-4321}:4321"'));
	});

	it('has a single service, with the database inside', () => {
		const services = read('docker-compose.yml').split(/^services:\r?$/m)[1].split(/^volumes:\r?$/m)[0];
		assert.deepEqual([...services.matchAll(/^ {2}([a-z]+):\r?$/gm)].map((match) => match[1]), ['orbitarr']);
	});
});

describe('installation guide', () => {
	it('pins the example to this release', () => {
		assert.ok(read('README.md').includes(`image: ghcr.io/doreybenjamin/orbitarr:v${version} `));
	});

	it('downloads the compose file of this release', () => {
		assert.ok(read('README.md').includes(`/orbitarr/v${version}/docker-compose.yml`));
	});
});
