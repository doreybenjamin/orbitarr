/** Home preview pool — bounded so SSR stays under DB/TMDb budgets (/upcoming loads the full catalog). */
export const HOME_UPCOMING_FETCH = 300;

/** Upper bound when loading the full upcoming catalog for SSR. */
export const UPCOMING_CATALOG_FETCH_CAP = 2_000;

/** Home preview: one row on desktop, two rows on mobile. */
export const HOME_PEOPLE_PREVIEW = 20;

/** Home: fetch pool for suggested collaborator talents. */
export const HOME_SUGGESTED_TALENT_FETCH = 40;

/** Home preview: suggested talents row (matches poster preview width). */
export const HOME_SUGGESTED_TALENT_PREVIEW = 14;
