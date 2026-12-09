const regionNamesFr = new Intl.DisplayNames(['fr'], { type: 'region' });
const regionNamesEn = new Intl.DisplayNames(['en'], { type: 'region' });

const COUNTRY_ALIASES: Record<string, string> = {
	'etats unis': 'US',
	'etats unis d amerique': 'US',
	'united states': 'US',
	'united states of america': 'US',
	usa: 'US',
	'u s a': 'US',
	'royaume uni': 'GB',
	'united kingdom': 'GB',
	'great britain': 'GB',
	uk: 'GB',
	'u k': 'GB',
	'coree du sud': 'KR',
	'south korea': 'KR',
	'republic of korea': 'KR',
	'coree du nord': 'KP',
	'north korea': 'KP',
	'peoples republic of china': 'CN',
	chine: 'CN',
	china: 'CN',
	'hong kong': 'HK',
	'taiwan': 'TW',
	'republique tcheque': 'CZ',
	'czech republic': 'CZ',
	'russie': 'RU',
	russia: 'RU',
	'federation de russie': 'RU',
	'russian federation': 'RU',
	'emirats arabes unis': 'AE',
	'united arab emirates': 'AE',
};

function normalizeCountryName(value: string): string {
	return value
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[.']/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

export function parseCountryCode(value: string | null | undefined): string | null {
	if (!value) {
		return null;
	}
	const code = value.trim().toUpperCase();
	if (!/^[A-Z]{2}$/.test(code)) {
		return null;
	}
	return code;
}

export function countryLabel(code: string): string {
	try {
		return regionNamesEn.of(code) ?? code;
	} catch {
		return code;
	}
}

export function parseOriginCountries(value: unknown): string[] | null {
	if (!Array.isArray(value)) {
		return null;
	}
	const codes = value
		.map((item) => (typeof item === 'string' ? item.trim().toUpperCase() : ''))
		.filter((code) => /^[A-Z]{2}$/.test(code));
	if (codes.length === 0) {
		return null;
	}
	return [...new Set(codes)];
}

function lookupCountryName(name: string): string | null {
	const normalized = normalizeCountryName(name);
	if (!normalized) {
		return null;
	}
	const alias = COUNTRY_ALIASES[normalized];
	if (alias) {
		return alias;
	}
	for (const code of ISO_COUNTRY_CODES) {
		try {
			if (normalizeCountryName(regionNamesFr.of(code) ?? '') === normalized || normalizeCountryName(regionNamesEn.of(code) ?? '') === normalized) {
				return code;
			}
			if (normalizeCountryName(regionNamesEn.of(code) ?? '') === normalized) {
				return code;
			}
		} catch {
			continue;
		}
	}
	return null;
}

export function countryFromPlaceOfBirth(place: string | null | undefined): string | null {
	if (!place?.trim()) {
		return null;
	}
	const segments = place
		.split(',')
		.map((part) => part.trim())
		.filter(Boolean);
	for (let index = segments.length - 1; index >= 0; index -= 1) {
		const code = lookupCountryName(segments[index]!);
		if (code) {
			return code;
		}
	}
	return lookupCountryName(place.trim());
}

export function matchesMediaCountryFilter(
	originCountries: string[] | null | undefined,
	filter: string | null,
): boolean {
	if (!filter) {
		return true;
	}
	return (originCountries ?? []).includes(filter);
}

export function matchesTalentCountryFilter(
	placeOfBirth: string | null | undefined,
	filter: string | null,
): boolean {
	if (!filter) {
		return true;
	}
	return countryFromPlaceOfBirth(placeOfBirth) === filter;
}

export function sortCountryOptions(codes: Iterable<string>): Array<{ code: string; label: string }> {
	return [...new Set(codes)]
		.map((code) => ({ code, label: countryLabel(code) }))
		.sort((a, b) => a.label.localeCompare(b.label, 'en'));
}

export function listMediaCountries(rows: Array<{ media: { originCountries?: string[] | null } }>): Array<{
	code: string;
	label: string;
}> {
	const codes = new Set<string>();
	for (const row of rows) {
		for (const code of row.media.originCountries ?? []) {
			if (parseCountryCode(code)) {
				codes.add(code);
			}
		}
	}
	return sortCountryOptions(codes);
}

export function listTalentCountries(
	rows: Array<{ talent: { placeOfBirth?: string | null } }>,
): Array<{ code: string; label: string }> {
	const codes = new Set<string>();
	for (const row of rows) {
		const code = countryFromPlaceOfBirth(row.talent.placeOfBirth);
		if (code) {
			codes.add(code);
		}
	}
	return sortCountryOptions(codes);
}

/** Common TMDb origin_country codes — used for alias reverse lookup only. */
const ISO_COUNTRY_CODES = [
	'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AS', 'AT', 'AU', 'AW', 'AX', 'AZ',
	'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS',
	'BT', 'BV', 'BW', 'BY', 'BZ', 'CA', 'CC', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN',
	'CO', 'CR', 'CU', 'CV', 'CW', 'CX', 'CY', 'CZ', 'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ', 'EC', 'EE',
	'EG', 'EH', 'ER', 'ES', 'ET', 'FI', 'FJ', 'FK', 'FM', 'FO', 'FR', 'GA', 'GB', 'GD', 'GE', 'GF',
	'GG', 'GH', 'GI', 'GL', 'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 'GT', 'GU', 'GW', 'GY', 'HK', 'HM',
	'HN', 'HR', 'HT', 'HU', 'ID', 'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IR', 'IS', 'IT', 'JE', 'JM',
	'JO', 'JP', 'KE', 'KG', 'KH', 'KI', 'KM', 'KN', 'KP', 'KR', 'KW', 'KY', 'KZ', 'LA', 'LB', 'LC',
	'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV', 'LY', 'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MH', 'MK',
	'ML', 'MM', 'MN', 'MO', 'MP', 'MQ', 'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ', 'NA',
	'NC', 'NE', 'NF', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU', 'NZ', 'OM', 'PA', 'PE', 'PF', 'PG',
	'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PW', 'PY', 'QA', 'RE', 'RO', 'RS', 'RU', 'RW',
	'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS',
	'ST', 'SV', 'SX', 'SY', 'SZ', 'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN', 'TO',
	'TR', 'TT', 'TV', 'TW', 'TZ', 'UA', 'UG', 'UM', 'US', 'UY', 'UZ', 'VA', 'VC', 'VE', 'VG', 'VI',
	'VN', 'VU', 'WF', 'WS', 'YE', 'YT', 'ZA', 'ZM', 'ZW',
] as const;
