import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseArrMovie, parseArrSeries, posterPathFromArrImages } from './parse';
import { tmdbPathFromUrl } from '../tmdb/images';

describe('arr TMDb linking', () => {
	it('extracts TMDb poster paths and ignores Arr local covers', () => {
		assert.equal(
			tmdbPathFromUrl('https://image.tmdb.org/t/p/original/abc123.jpg'),
			'/abc123.jpg',
		);
		assert.equal(tmdbPathFromUrl('/MediaCover/1/poster.jpg'), null);
		assert.equal(
			posterPathFromArrImages([
				{
					coverType: 'poster',
					url: '/MediaCover/1/poster.jpg',
					remoteUrl: 'https://image.tmdb.org/t/p/w500/posterHash.jpg',
				},
			]),
			'/posterHash.jpg',
		);
	});

	it('keeps Radarr tmdbId plus metadata for local cache', () => {
		const movie = parseArrMovie({
			id: 44,
			title: 'Dune',
			tmdbId: 438631,
			imdbId: 'tt1160419',
			overview: 'A desert planet.',
			year: 2021,
			inCinemas: '2021-09-15T00:00:00Z',
			hasFile: true,
			images: [
				{
					coverType: 'poster',
					remoteUrl: 'https://image.tmdb.org/t/p/original/dune.jpg',
				},
			],
		});
		assert.equal(movie?.tmdbId, 438631);
		assert.equal(movie?.posterPath, '/dune.jpg');
		assert.equal(movie?.releaseDate, '2021-09-15');
		assert.equal(movie?.imdbId, 'tt1160419');
	});

	it('drops Sonarr series without a usable TMDb or TVDb id', () => {
		const skipped = parseArrSeries({ id: 1, title: 'Unknown' });
		assert.equal(skipped?.tmdbId, null);
		assert.equal(skipped?.tvdbId, null);
		const series = parseArrSeries({
			id: 9,
			title: 'Andor',
			tvdbId: 366304,
			tmdbId: 83867,
			firstAired: '2022-09-21',
			statistics: { episodeFileCount: 12 },
		});
		assert.equal(series?.tmdbId, 83867);
		assert.equal(series?.tvdbId, 366304);
		assert.equal(series?.hasFile, true);
	});
});
