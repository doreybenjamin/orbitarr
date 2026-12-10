// Read-only stand-in for Radarr (port 27878) and Sonarr (port 28989).
// Serves the library written by seed.ts and refuses every write, so nothing real can be modified.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

export const MOCK_PORTS = { radarr: 27878, sonarr: 28989 };
const LIBRARY = new URL('./.cache/library.json', import.meta.url);

async function library() {
	try {
		return JSON.parse(await readFile(LIBRARY, 'utf8'));
	} catch {
		return { movies: [], series: [] };
	}
}

const profiles = [
	{ id: 1, name: 'HD-1080p' },
	{ id: 2, name: 'Ultra-HD' },
];

function handler(kind) {
	return async (request, response) => {
		const send = (status, body) => {
			response.writeHead(status, { 'content-type': 'application/json' });
			response.end(JSON.stringify(body));
		};
		if (request.method !== 'GET') return send(405, { message: 'Demo mock is read-only' });
		const url = new URL(request.url, 'http://localhost');
		const path = url.pathname.replace('/api/v3/', '');
		if (path === 'system/status') {
			return send(200, { appName: kind === 'radarr' ? 'Radarr' : 'Sonarr', version: 'demo' });
		}
		if (path === 'qualityprofile') return send(200, profiles);
		if (path === 'tag') {
			return send(200, [
				{ id: 1, label: 'favorites' },
				{ id: 2, label: 'family' },
			]);
		}
		if (path === 'rootfolder') {
			return send(200, [{ id: 1, path: kind === 'radarr' ? '/media/movies' : '/media/series', accessible: true }]);
		}
		const data = await library();
		const items = kind === 'radarr' ? data.movies : data.series;
		if (path === 'movie' || path === 'series') {
			const key = kind === 'radarr' ? 'tmdbId' : 'tvdbId';
			const wanted = url.searchParams.get(key);
			return send(200, wanted ? items.filter((item) => String(item[key]) === wanted) : items);
		}
		const single = items.find((item) => path === `movie/${item.id}` || path === `series/${item.id}`);
		return single ? send(200, single) : send(404, { message: 'Not found' });
	};
}

export async function startMockArr() {
	const servers = [];
	for (const [kind, port] of Object.entries(MOCK_PORTS)) {
		const server = createServer(handler(kind));
		await new Promise((resolve, reject) => {
			server.once('error', reject);
			server.listen(port, '127.0.0.1', resolve);
		});
		servers.push(server);
	}
	return () => servers.forEach((server) => server.close());
}
