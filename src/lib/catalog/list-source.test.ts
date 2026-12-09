import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { filterPosterSource, sortFollowedTalentRows, parseTalentListSort } from './list-source';
import type { CatalogPoster } from '../query/catalog';

function posterRow(id: string, type: 'movie' | 'series' = 'movie'): CatalogPoster {
	return {
		media: {
			id,
			type,
			tmdbId: Number(id),
			title: `Title ${id}`,
			posterPath: null,
			releaseDate: '2026-01-01',
			firstAirDate: null,
			originCountries: null,
			voteAverage: null,
		} as unknown as CatalogPoster['media'],
		hasFile: null,
		arrStatus: null,
	};
}

function row(name: string, createdAt: Date) {
	return {
		talent: {
			id: name,
			tmdbId: 1,
			name,
			profilePath: null,
			knownForDepartment: null,
			placeOfBirth: null,
		},
		follow: {
			automationEnabled: false,
			createdAt,
		},
	};
}

describe('talent list sort', () => {
	it('filters poster source through filterCatalogRows', () => {
		const movie = posterRow('1', 'movie');
		const series = posterRow('2', 'series');
		const filtered = filterPosterSource([movie, series], {
			type: 'movie',
			talentTmdbId: null,
			arr: 'all',
			year: null,
			country: null,
			sort: 'release-asc',
		});
		assert.equal(filtered.length, 1);
		assert.equal(filtered[0]?.media.type, 'movie');
	});

	it('parses talent list sort options only', () => {
		assert.equal(parseTalentListSort('added-desc'), 'added-desc');
		assert.equal(parseTalentListSort('release-asc'), 'name-asc');
		assert.equal(parseTalentListSort(null), 'name-asc');
	});

	it('sorts followed talents by follow date', () => {
		const rows = [
			row('Charlie', new Date('2024-01-01')),
			row('Alice', new Date('2026-01-01')),
			row('Bob', new Date('2025-01-01')),
		];
		const sorted = sortFollowedTalentRows(rows, 'added-desc');
		assert.deepEqual(sorted.map((item) => item.talent.name), ['Alice', 'Bob', 'Charlie']);
	});

	it('sorts followed talents by name', () => {
		const rows = [
			row('Charlie', new Date('2024-01-01')),
			row('Alice', new Date('2026-01-01')),
			row('Bob', new Date('2025-01-01')),
		];
		const sorted = sortFollowedTalentRows(rows, 'name-asc');
		assert.deepEqual(sorted.map((item) => item.talent.name), ['Alice', 'Bob', 'Charlie']);
	});
});
