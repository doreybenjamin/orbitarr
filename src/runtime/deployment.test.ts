import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');
const { version } = JSON.parse(read('package.json')) as { version: string };

describe('published deployment', () => {
	it('pulls the image of this release, without building it', () => {
		const compose = read('docker-compose.yml');
		assert.ok(compose.includes(`ghcr.io/doreybenjamin/orbitarr:\${ORBITARR_VERSION:-v${version}}`));
		assert.doesNotMatch(compose, /^\s+build:/m);
	});

	it('has one application service next to the database', () => {
		const services = read('docker-compose.yml').split(/^services:\r?$/m)[1].split(/^volumes:\r?$/m)[0];
		assert.deepEqual([...services.matchAll(/^ {2}([a-z]+):\r?$/gm)].map((match) => match[1]), ['db', 'orbitarr']);
	});
});

describe('installation guide', () => {
	it('downloads the compose file of this release', () => {
		assert.ok(read('README.md').includes(`/orbitarr/v${version}/docker-compose.yml`));
	});
});
