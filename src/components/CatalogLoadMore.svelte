<script lang="ts">
	import { onDestroy } from 'svelte';
	import { mount, unmount } from 'svelte';
	import PersonCardItem from './PersonCardItem.svelte';
	import PosterCardItem from './PosterCardItem.svelte';
	import type { SerializedPersonCard, SerializedPosterCard } from '../lib/catalog/serialize';
	import type { CatalogListSource } from '../lib/catalog/list-source';

	type Variant = 'poster' | 'person';

	interface Props {
		source: CatalogListSource;
		query: string;
		page: number;
		hasMore: boolean;
		total: number;
		visibleCount: number;
		variant: Variant;
		gridId: string;
	}

	let {
		source,
		query,
		page: initialPage,
		hasMore: initialHasMore,
		total,
		visibleCount: initialVisibleCount,
		variant,
		gridId,
	}: Props = $props();

	let page = $state(1);
	let hasMore = $state(false);
	let pending = $state(false);
	let visibleCount = $state(0);
	let sentinel = $state<HTMLDivElement | null>(null);
	const mounted: ReturnType<typeof mount>[] = [];
	let observer: IntersectionObserver | null = null;

	$effect.pre(() => {
		page = initialPage;
		hasMore = initialHasMore;
		visibleCount = initialVisibleCount;
	});

	$effect(() => {
		if (!sentinel || !hasMore) {
			return;
		}
		observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					void loadMore();
				}
			},
			{ rootMargin: '320px 0px' },
		);
		observer.observe(sentinel);
		return () => {
			observer?.disconnect();
			observer = null;
		};
	});

	async function loadMore() {
		if (pending || !hasMore) {
			return;
		}
		pending = true;
		try {
			const params = new URLSearchParams(query);
			params.set('page', String(page + 1));
			const response = await fetch(`/api/catalog/list-chunk?source=${source}&${params.toString()}`);
			const body = (await response.json().catch(() => null)) as {
				items?: SerializedPosterCard[] | SerializedPersonCard[];
				hasMore?: boolean;
				page?: number;
				total?: number;
				error?: string;
			} | null;
			if (!response.ok || !body?.items) {
				return;
			}

			const grid = document.getElementById(gridId);
			if (!grid) {
				return;
			}

			for (const item of body.items) {
				if (variant === 'person') {
					mounted.push(
						mount(PersonCardItem, {
							target: grid,
							props: { item: item as SerializedPersonCard },
						}),
					);
				} else {
					mounted.push(
						mount(PosterCardItem, {
							target: grid,
							props: { item: item as SerializedPosterCard },
						}),
					);
				}
			}

			page = body.page ?? page + 1;
			hasMore = Boolean(body.hasMore);
			visibleCount = Math.min(body.total ?? total, visibleCount + body.items.length);
		} finally {
			pending = false;
		}
	}

	onDestroy(() => {
		for (const instance of mounted) {
			unmount(instance);
		}
	});
</script>

{#if hasMore}
	<div class="catalog-load-more" bind:this={sentinel} aria-live="polite">
		<p class="text-sm text-orbitarr-muted">
			{pending ? 'Loading…' : `${visibleCount} of ${total}`}
		</p>
	</div>
{/if}
