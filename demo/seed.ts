// Builds the demo data. Real metadata comes from TMDB; library, quality profiles,
// tags and activity history are fixtures. Run through `pnpm demo:seed`.
import { mkdir, writeFile } from 'node:fs/promises';
import { and, desc, eq, gt, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import { testArrConnection, upsertArrInstance } from '../src/lib/arr/service';
import { getDb } from '../src/lib/db/client';
import { activityEvents, media, mediaCredits, talents } from '../src/lib/db/schema';
import { runSyncTick } from '../src/lib/jobs/tick';
import { setMediaHidden } from '../src/lib/media/hide';
import { followTalent } from '../src/lib/talent/service';
import { tmdb } from '../src/lib/tmdb/client';
import { startMockArr, MOCK_PORTS } from './mock-arr.mjs';

// TMDB person ids.
const FOLLOWED = [
	{ id: 137427, name: 'Denis Villeneuve' },
	{ id: 525, name: 'Christopher Nolan' },
	{ id: 45400, name: 'Greta Gerwig' },
	{ id: 1373737, name: 'Florence Pugh' },
	{ id: 1253360, name: 'Pedro Pascal' },
	{ id: 947, name: 'Hans Zimmer' },
	{ id: 1136406, name: 'Tom Holland' },
	{ id: 505710, name: 'Zendaya' },
	{ id: 1190668, name: 'Timothée Chalamet' },
	{ id: 3223, name: 'Robert Downey Jr.' },
];
const SERIES = ['Severance', 'The Last of Us', 'Shōgun', 'Dune: Prophecy', 'Dark', 'Chernobyl'];
const LIBRARY_MOVIES = 28;
// Announced films already in Radarr, so upcoming lists show more than one state.
const PREPARED_UPCOMING = ['Dune: Part Three', 'Avengers: Doomsday'];

if (!/@127\.0\.0\.1:5434\//.test(process.env.DATABASE_URL ?? '')) {
	throw new Error('Refusing to seed: DATABASE_URL is not the isolated demo database (127.0.0.1:5434).');
}
if (!process.env.TMDB_ACCESS_TOKEN && !process.env.TMDB_API_KEY) {
	throw new Error('Add TMDB_ACCESS_TOKEN to .env.demo first.');
}

const image = (path: string | null | undefined, coverType: string) =>
	path ? [{ coverType, remoteUrl: `https://image.tmdb.org/t/p/original${path}` }] : [];

async function drain(label: string, minutes: number): Promise<void> {
	const deadline = Date.now() + minutes * 60_000;
	let quiet = 0;
	while (Date.now() < deadline && quiet < 2) {
		const result = await runSyncTick({ source: 'demo', budgetMs: 42_000 });
		console.log(`${label}: ${result.succeeded} jobs done, ${result.failed} failed`);
		quiet = result.processed === 0 ? quiet + 1 : 0;
	}
}

for (const person of FOLLOWED) {
	const { talent } = await followTalent(person.id);
	if (talent.name !== person.name) console.warn(`Expected ${person.name}, TMDB returned ${talent.name}`);
	console.log(`Following ${talent.name}`);
}
await drain('Filmographies', 6);

// Library fixture: well-known released films from the followed filmographies.
const films = await getDb()
	.selectDistinct({
		id: media.id,
		tmdbId: media.tmdbId,
		title: media.title,
		overview: media.overview,
		posterPath: media.posterPath,
		backdropPath: media.backdropPath,
		releaseDate: media.releaseDate,
		popularity: media.voteAverage,
	})
	.from(media)
	.innerJoin(mediaCredits, eq(mediaCredits.mediaId, media.id))
	.innerJoin(talents, eq(talents.id, mediaCredits.talentId))
	.where(
		and(
			eq(media.type, 'movie'),
			isNotNull(media.posterPath),
			isNotNull(media.voteAverage),
			lt(media.releaseDate, sql`to_char(current_date - 90, 'YYYY-MM-DD')`),
		),
	)
	.orderBy(desc(media.voteAverage))
	.limit(300);

const picked: typeof films = [];
for (const film of films) {
	if (picked.length >= LIBRARY_MOVIES) break;
	// Keep well-voted feature films only (drops shorts, documentaries about the making of, etc.).
	const details = await tmdb.movieDetails(film.tmdbId);
	const extra = details as unknown as { vote_count?: number; runtime?: number; genres?: { id: number }[] };
	if ((extra.vote_count ?? 0) < 1500 || (extra.runtime ?? 0) < 70) continue;
	if (extra.genres?.some((genre) => genre.id === 99)) continue;
	picked.push(film);
}

const movies = picked.map((film, index) => ({
	id: index + 1,
	tmdbId: film.tmdbId,
	title: film.title,
	overview: film.overview,
	year: Number(String(film.releaseDate).slice(0, 4)),
	inCinemas: film.releaseDate,
	images: [...image(film.posterPath, 'poster'), ...image(film.backdropPath, 'fanart')],
	qualityProfileId: index % 3 === 0 ? 1 : 2,
	tags: index % 4 === 0 ? [1] : [],
	monitored: true,
	hasFile: index % 9 !== 8,
	status: 'released',
}));

const announced = await getDb()
	.select()
	.from(media)
	.where(
		and(
			eq(media.type, 'movie'),
			inArray(media.title, PREPARED_UPCOMING),
			gt(media.releaseDate, sql`to_char(current_date, 'YYYY-MM-DD')`),
		),
	);
for (const film of announced) {
	movies.push({
		id: movies.length + 1,
		tmdbId: film.tmdbId,
		title: film.title,
		overview: film.overview,
		year: Number(String(film.releaseDate).slice(0, 4)),
		inCinemas: film.releaseDate,
		images: [...image(film.posterPath, 'poster'), ...image(film.backdropPath, 'fanart')],
		qualityProfileId: 2,
		tags: [],
		monitored: true,
		hasFile: false,
		status: 'announced',
	});
}

const series = [];
for (const name of SERIES) {
	const hit = (await tmdb.searchTv(name)).results[0] as unknown as {
		id: number;
		name: string;
		overview?: string;
		poster_path?: string;
		backdrop_path?: string;
		first_air_date?: string;
	};
	const external = (await tmdb.tvExternalIds(hit.id)) as unknown as { tvdb_id?: number };
	if (!external.tvdb_id) continue;
	series.push({
		id: series.length + 1,
		tmdbId: hit.id,
		tvdbId: external.tvdb_id,
		title: hit.name,
		overview: hit.overview,
		year: Number(hit.first_air_date?.slice(0, 4)),
		firstAired: hit.first_air_date,
		images: [...image(hit.poster_path, 'poster'), ...image(hit.backdrop_path, 'fanart')],
		qualityProfileId: 2,
		tags: [],
		monitored: true,
		status: 'continuing',
		statistics: { episodeFileCount: 8, episodeCount: 8, percentOfEpisodes: 100 },
	});
}

await mkdir(new URL('./.cache/', import.meta.url), { recursive: true });
await writeFile(new URL('./.cache/library.json', import.meta.url), JSON.stringify({ movies, series }, null, 2));
console.log(`Library fixture: ${movies.length} movies, ${series.length} series`);

const stopMock = await startMockArr();
for (const [type, name] of [['radarr', 'Radarr (demo)'], ['sonarr', 'Sonarr (demo)']] as const) {
	await upsertArrInstance({ type, name, baseUrl: `http://localhost:${MOCK_PORTS[type]}`, apiKey: 'demo-key' });
	await testArrConnection(type);
}
await runSyncTick({ source: 'demo', forceArrSync: true, budgetMs: 42_000 });
await drain('Library and details', 10);

// Hide announced films that have no poster yet, with the app's own "Hidden" feature.
const unillustrated = await getDb()
	.select({ tmdbId: media.tmdbId })
	.from(media)
	.where(
		and(
			eq(media.type, 'movie'),
			isNull(media.posterPath),
			gt(media.releaseDate, sql`to_char(current_date, 'YYYY-MM-DD')`),
		),
	);
for (const film of unillustrated) await setMediaHidden({ type: 'movie', tmdbId: film.tmdbId, hidden: true });

// Activity fixtures, spread over the last days. The rows written while seeding all share
// one timestamp, so they are spread out too.
const seeded = await getDb().select().from(activityEvents).orderBy(desc(activityEvents.createdAt));
for (const [index, event] of seeded.entries()) {
	await getDb()
		.update(activityEvents)
		.set({ createdAt: new Date(Date.now() - (60 + index * 7) * 3_600_000) })
		.where(eq(activityEvents.id, event.id));
}
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
await getDb().insert(activityEvents).values(
	[
		...movies.slice(0, 5).map((movie, index) => ({
			action: 'movie_added',
			detail: { title: movie.title, reason: 'manual' },
			createdAt: hoursAgo(3 + index * 9),
		})),
		...series.slice(0, 2).map((show, index) => ({
			action: 'series_added',
			detail: { title: show.title, reason: 'manual' },
			createdAt: hoursAgo(20 + index * 31),
		})),
	],
);

stopMock();
console.log('Demo data ready.');
process.exit(0);
