/** TMDB content locales offered in Settings. Interface copy stays English. */
export const TMDB_CONTENT_LANGUAGES = [
	{ code: 'en-US', label: 'English (United States)' },
	{ code: 'en-GB', label: 'English (United Kingdom)' },
	{ code: 'fr-FR', label: 'French' },
	{ code: 'de-DE', label: 'German' },
	{ code: 'es-ES', label: 'Spanish (Spain)' },
	{ code: 'es-MX', label: 'Spanish (Mexico)' },
	{ code: 'it-IT', label: 'Italian' },
	{ code: 'pt-BR', label: 'Portuguese (Brazil)' },
	{ code: 'pt-PT', label: 'Portuguese (Portugal)' },
	{ code: 'ja-JP', label: 'Japanese' },
	{ code: 'ko-KR', label: 'Korean' },
	{ code: 'zh-CN', label: 'Chinese (Simplified)' },
	{ code: 'nl-NL', label: 'Dutch' },
	{ code: 'pl-PL', label: 'Polish' },
	{ code: 'sv-SE', label: 'Swedish' },
	{ code: 'da-DK', label: 'Danish' },
	{ code: 'nb-NO', label: 'Norwegian' },
	{ code: 'fi-FI', label: 'Finnish' },
	{ code: 'ru-RU', label: 'Russian' },
	{ code: 'tr-TR', label: 'Turkish' },
	{ code: 'ar-SA', label: 'Arabic' },
	{ code: 'hi-IN', label: 'Hindi' },
] as const;

export type TmdbContentLanguage = (typeof TMDB_CONTENT_LANGUAGES)[number]['code'];

export const DEFAULT_TMDB_CONTENT_LANGUAGE: TmdbContentLanguage = 'en-US';

const ALLOWED = new Set<string>(TMDB_CONTENT_LANGUAGES.map((item) => item.code));

export function isTmdbContentLanguage(value: string | null | undefined): value is TmdbContentLanguage {
	return typeof value === 'string' && ALLOWED.has(value);
}

export type TmdbLanguageSource = 'saved' | 'env' | 'default';

/**
 * Saved household choice wins. Otherwise a valid `TMDB_LANGUAGE` is the server default.
 * Anything else uses English (`en-US`).
 */
export function resolveTmdbContentLanguage(
	stored: string | null | undefined,
	envLanguage: string | null | undefined,
): { language: TmdbContentLanguage; source: TmdbLanguageSource } {
	if (isTmdbContentLanguage(stored)) {
		return { language: stored, source: 'saved' };
	}
	if (isTmdbContentLanguage(envLanguage)) {
		return { language: envLanguage, source: 'env' };
	}
	return { language: DEFAULT_TMDB_CONTENT_LANGUAGE, source: 'default' };
}
