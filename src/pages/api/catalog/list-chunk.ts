import type { APIRoute } from 'astro';
import { handleRouteError, jsonError } from '../../../lib/server/api';
import {
	filterFollowedTalentRows,
	filterPosterSource,
	loadCatalogListSource,
	parseCatalogListFiltersForSource,
	parseTalentListQuery,
	parseTalentListSort,
	type CatalogListSource,
	type FollowedTalentRow,
} from '../../../lib/catalog/list-source';
import { parseCatalogListFilters, TALENT_LIST_DEFAULT_SORT } from '../../../lib/catalog/filters';
import { serializeCatalogPoster, serializeFollowedTalent } from '../../../lib/catalog/serialize';
import type { CatalogPoster } from '../../../lib/query/catalog';
import { paginateList, parsePage } from '../../../lib/query/pagination';

export const prerender = false;

function parseSource(value: string | null): CatalogListSource | null {
	if (
		value === 'upcoming' ||
		value === 'trending-movies' ||
		value === 'trending-series' ||
		value === 'followed-talent'
	) {
		return value;
	}
	return null;
}

export const GET: APIRoute = async ({ url }) => {
	const source = parseSource(url.searchParams.get('source'));
	if (!source) {
		return jsonError('Invalid source', 400);
	}
	const page = parsePage(url.searchParams.get('page'));
	try {
		if (source === 'followed-talent') {
			const baseFilters = parseCatalogListFilters(url.searchParams, { sort: TALENT_LIST_DEFAULT_SORT });
			const catalogFilters = {
				...baseFilters,
				sort: parseTalentListSort(url.searchParams.get('sort')),
			};
			const rows = filterFollowedTalentRows(
				(await loadCatalogListSource(source)) as FollowedTalentRow[],
				parseTalentListQuery(url.searchParams),
				catalogFilters.country,
				catalogFilters.sort,
			);
			const result = paginateList(rows, page);
			return Response.json({
				variant: 'person',
				page: result.page,
				total: result.total,
				hasMore: result.hasMore,
				items: result.rows.map(serializeFollowedTalent),
			});
		}

		const raw = (await loadCatalogListSource(source)) as CatalogPoster[];
		const filters = parseCatalogListFiltersForSource(source, url.searchParams);
		const filtered = filterPosterSource(raw, filters);
		const result = paginateList(filtered, page);
		return Response.json({
			variant: 'poster',
			page: result.page,
			total: result.total,
			hasMore: result.hasMore,
			items: result.rows.map(serializeCatalogPoster),
		});
	} catch (error) {
		return handleRouteError(error);
	}
};
