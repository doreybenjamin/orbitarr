import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	countryFromPlaceOfBirth,
	countryLabel,
	listMediaCountries,
	listTalentCountries,
	matchesMediaCountryFilter,
	matchesTalentCountryFilter,
	parseCountryCode,
	parseOriginCountries,
} from './countries';

describe('catalog countries', () => {
	it('parses ISO country codes from query params', () => {
		assert.equal(parseCountryCode('fr'), 'FR');
		assert.equal(parseCountryCode('USA'), null);
		assert.equal(parseCountryCode(null), null);
	});

	it('parses TMDb origin_country arrays', () => {
		assert.deepEqual(parseOriginCountries(['us', 'FR', 'fr']), ['US', 'FR']);
		assert.equal(parseOriginCountries([]), null);
		assert.equal(parseOriginCountries('US'), null);
	});

	it('derives talent country from place of birth', () => {
		assert.equal(countryFromPlaceOfBirth('Paris, France'), 'FR');
		assert.equal(countryFromPlaceOfBirth('Seoul, South Korea'), 'KR');
		assert.equal(countryFromPlaceOfBirth('New York City, New York, USA'), 'US');
		assert.equal(countryFromPlaceOfBirth(null), null);
	});

	it('filters media and talent rows by country', () => {
		assert.equal(matchesMediaCountryFilter(['US', 'CA'], 'US'), true);
		assert.equal(matchesMediaCountryFilter(['FR'], 'US'), false);
		assert.equal(matchesMediaCountryFilter(null, 'US'), false);
		assert.equal(matchesMediaCountryFilter(['FR'], null), true);
		assert.equal(matchesTalentCountryFilter('Paris, France', 'FR'), true);
		assert.equal(matchesTalentCountryFilter('Paris, France', 'US'), false);
	});

	it('lists unique country options for catalog rows', () => {
		const codes = listMediaCountries([
			{ media: { originCountries: ['US', 'FR'] } },
			{ media: { originCountries: ['FR'] } },
		]).map((row) => row.code);
		assert.deepEqual(new Set(codes), new Set(['FR', 'US']));
		assert.equal(codes.length, 2);
		assert.equal(codes[0], codes.slice().sort((a, b) => countryLabel(a).localeCompare(countryLabel(b), 'en'))[0]);
		const talentCodes = listTalentCountries([
			{ talent: { placeOfBirth: 'Paris, France' } },
			{ talent: { placeOfBirth: 'Seoul, South Korea' } },
		]).map((row) => row.code);
		assert.deepEqual(new Set(talentCodes), new Set(['FR', 'KR']));
	});

	it('labels countries in English', () => {
		assert.equal(countryLabel('FR'), 'France');
		assert.equal(countryLabel('US'), 'United States');
	});
});
