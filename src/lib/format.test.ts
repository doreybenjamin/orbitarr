import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	arrPresence,
	collapseSharedPosterRows,
	excludeMassGuestAppearanceTitles,
	extraFollowedTalents,
	isCompanionTitle,
	isMassGuestAppearanceTitle,
	isUpcomingTitle,
	mergeFollowedTalentCountsAfterCollapse,
	normalizeGenreList,
	posterTalentProps,
	presenceLabel,
	seriesSummary,
} from './format';

describe('title presence', () => {
	it('treats a future date as upcoming when the title is not in *arr', () => {
		assert.equal(isUpcomingTitle({ releaseDate: '2099-01-01' }, '2026-08-15'), true);
		assert.equal(isUpcomingTitle({ firstAirDate: '2020-01-01' }, '2026-08-15'), false);
		assert.equal(isUpcomingTitle({ status: 'Planned' }, '2026-08-15'), true);
		assert.equal(isUpcomingTitle({ status: 'Released' }, '2026-08-15'), false);
	});

	it('keeps Present and Prepared ahead of Upcoming', () => {
		assert.equal(
			arrPresence({ hasFile: true, releaseDate: '2099-01-01' }),
			'Present',
		);
		assert.equal(
			arrPresence({ hasFile: false, arrStatus: 'released', releaseDate: '2099-01-01' }),
			'Prepared',
		);
		assert.equal(arrPresence({ hasFile: null, releaseDate: '2099-01-01' }), 'Upcoming');
		assert.equal(arrPresence({ hasFile: null, releaseDate: '2014-01-01' }), 'Missing');
	});

	it('summarizes seasons and episodes', () => {
		assert.equal(seriesSummary({ seasonCount: 3, episodeCount: 24 }), '3 seasons · 24 episodes');
		assert.equal(seriesSummary({ seasonCount: 1, episodeCount: 1 }), '1 season · 1 episode');
		assert.equal(seriesSummary({ seasonCount: null, episodeCount: null }), null);
	});

	it('labels presence in French without changing keys', () => {
		assert.equal(presenceLabel('Present'), 'In library');
		assert.equal(presenceLabel('Prepared'), 'Prepared');
		assert.equal(presenceLabel('Missing'), 'Missing');
		assert.equal(presenceLabel('Upcoming'), 'Upcoming');
		assert.equal(presenceLabel('Hidden'), 'Hidden');
	});

	it('normalizes genre lists from cache rows', () => {
		assert.deepEqual(normalizeGenreList(['Action', 'Drama']), ['Action', 'Drama']);
		assert.deepEqual(normalizeGenreList(null), []);
		assert.deepEqual(normalizeGenreList({ name: 'Action' }), []);
		assert.deepEqual(normalizeGenreList(['Action', 42, '']), ['Action']);
	});

	it('detects making-of companion titles', () => {
		assert.equal(isCompanionTitle('Made in Eddington', 'Self'), true);
		assert.equal(isCompanionTitle('Eddington', 'Vernon Jefferson Peak'), false);
		assert.equal(isCompanionTitle('Bigger Than Life - The Making of Elvis', 'Self'), true);
	});

	it('keeps one title when two credits share the same poster', () => {
		const rows = collapseSharedPosterRows([
			{
				media: { title: 'Made in Eddington', posterPath: '/same.jpg', tmdbId: 1 },
				character: 'Self',
			},
			{
				media: { title: 'Eddington', posterPath: '/same.jpg', tmdbId: 2 },
				character: 'Vernon Jefferson Peak',
			},
			{
				media: { title: 'Caught Stealing', posterPath: '/other.jpg', tmdbId: 3 },
				character: 'Hank',
			},
		]);
		assert.equal(rows.length, 2);
		assert.equal(rows[0]?.media.title, 'Eddington');
		assert.equal(rows[1]?.media.title, 'Caught Stealing');
	});

	it('drops Made in X when X is also in the list even with different posters', () => {
		const rows = collapseSharedPosterRows([
			{
				media: { title: 'Made in Eddington', posterPath: '/9W5J.jpg', tmdbId: 1593893 },
				character: 'Self',
			},
			{
				media: { title: 'Caught Stealing', posterPath: '/cvda.jpg', tmdbId: 1245993 },
				character: 'Hank Thompson',
			},
			{
				media: { title: 'Eddington', posterPath: '/4GIq.jpg', tmdbId: 648878 },
				character: 'Vernon Jefferson Peak',
			},
		]);
		assert.deepEqual(
			rows.map((row) => row.media.title),
			['Caught Stealing', 'Eddington'],
		);
	});

	it('derives extra followed talent count for poster badges', () => {
		assert.equal(extraFollowedTalents(1), 0);
		assert.equal(extraFollowedTalents(3), 2);
		assert.deepEqual(
			posterTalentProps({
				talentTmdbId: 42,
				talentName: 'Alice',
				talentProfilePath: '/a.jpg',
				followedTalentCount: 3,
			}),
			{
				talent: { tmdbId: 42, name: 'Alice', profilePath: '/a.jpg' },
				extraFollowedTalents: 2,
			},
		);
	});

	it('flags mass guest appearances when many followed talents share a title', () => {
		assert.equal(isMassGuestAppearanceTitle(20), false);
		assert.equal(isMassGuestAppearanceTitle(21), true);
		assert.deepEqual(
			excludeMassGuestAppearanceTitles([
				{ media: { title: 'Film' }, followedTalentCount: 2 },
				{ media: { title: 'Hot Ones' }, followedTalentCount: 44 },
			]).map((row) => row.media.title),
			['Film'],
		);
	});

	it('merges followed talent counts after poster collapse', () => {
		const allRows = [
			{
				media: { title: 'Alpha', posterPath: '/same.jpg', tmdbId: 1 },
				followedTalentCount: 3,
			},
			{
				media: { title: 'Beta', posterPath: '/same.jpg', tmdbId: 2 },
				followedTalentCount: 1,
			},
		];
		const collapsed = collapseSharedPosterRows(allRows);
		const merged = mergeFollowedTalentCountsAfterCollapse(allRows, collapsed);
		assert.equal(merged.length, 1);
		assert.equal(merged[0]?.followedTalentCount, 3);
	});
});
