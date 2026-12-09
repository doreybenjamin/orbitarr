<script lang="ts">
	import { avatarFallbackBackground, avatarInitials } from '../lib/avatar';
	import { tmdbImageUrl } from '../lib/tmdb/images';

	type Person = {
		href: string;
		name: string;
		profilePath: string | null;
		meta?: string;
		followed?: boolean;
	};

	type NavPlacement = 'sides' | 'header';

	interface Props {
		people: Person[];
		heading?: string;
		navPlacement?: NavPlacement;
		ariaLabel?: string;
	}

	let {
		people,
		heading,
		navPlacement = 'sides',
		ariaLabel = 'People',
	}: Props = $props();

	let carouselEl = $state<HTMLDivElement | null>(null);
	let touchScroll = $state(false);
	let pageSize = $state(6);
	let page = $state(0);

	let brokenImages = $state.raw(new Set<string>());

	function markImageBroken(key: string) {
		if (brokenImages.has(key)) return;
		brokenImages = new Set([...brokenImages, key]);
	}

	function pageSizeForWidth(width: number, totalPeople: number): number {
		if (width <= 0) return 1;
		const root = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		const card = 6 * root;
		const gap = 0.85 * root;
		const nav = 2.75 * root;
		const fit = (available: number) => Math.max(1, Math.floor((available + gap) / (card + gap)));
		let size = fit(width);
		if (navPlacement === 'sides' && totalPeople > size) {
			size = fit(width - nav);
		}
		return size;
	}

	function updatePageSize() {
		if (!carouselEl) return;
		pageSize = pageSizeForWidth(carouselEl.clientWidth, people.length);
	}

	$effect(() => {
		const node = carouselEl;
		if (!node) return;
		updatePageSize();
		const observer = new ResizeObserver(updatePageSize);
		observer.observe(node);
		return () => observer.disconnect();
	});

	$effect(() => {
		const query = window.matchMedia('(max-width: 639px)');
		const update = () => {
			touchScroll = query.matches;
		};
		update();
		query.addEventListener('change', update);
		return () => query.removeEventListener('change', update);
	});

	const pageCount = $derived(Math.max(1, Math.ceil(people.length / pageSize)));
	const safePage = $derived(Math.min(page, pageCount - 1));
	const displayed = $derived(
		touchScroll ? people : people.slice(safePage * pageSize, safePage * pageSize + pageSize),
	);
	const canPrev = $derived(!touchScroll && safePage > 0);
	const canNext = $derived(!touchScroll && safePage < pageCount - 1);
	const showNav = $derived(!touchScroll && pageCount > 1);
	const headerNav = $derived(navPlacement === 'header');

	function go(delta: -1 | 1) {
		page = Math.min(pageCount - 1, Math.max(0, safePage + delta));
	}
</script>

{#if people.length > 0}
	<div
		bind:this={carouselEl}
		class="people-carousel"
		class:has-header-nav={headerNav}
		role="region"
		aria-roledescription="carousel"
		aria-label={ariaLabel}
	>
		{#if heading}
			<div class="section-heading">
				<h2>{heading}</h2>
				{#if headerNav && showNav}
					<div class="carousel-header-nav">
						<button
							type="button"
							class="people-carousel-btn is-header"
							aria-label="Previous page"
							disabled={!canPrev}
							onclick={() => go(-1)}
						>
							‹
						</button>
						<button
							type="button"
							class="people-carousel-btn is-header"
							aria-label="Next page"
							disabled={!canNext}
							onclick={() => go(1)}
						>
							›
						</button>
					</div>
				{/if}
			</div>
		{/if}

		<div class="people-carousel-row">
			{#if !headerNav && showNav && canPrev}
				<button
					type="button"
					class="people-carousel-btn"
					aria-label="Previous page"
					onclick={() => go(-1)}
				>
					‹
				</button>
			{/if}

			<div
				class="people-carousel-viewport"
				class:is-touch-scroll={touchScroll}
				aria-atomic={!touchScroll}
			>
				<div class="people-grid">
					{#each displayed as person (`${person.href}:${person.name}`)}
						{@const image = tmdbImageUrl(person.profilePath, 'w185')}
						{@const imageLarge = tmdbImageUrl(person.profilePath, 'w342')}
						{@const personKey = `${person.href}:${person.name}`}
						{@const showImage = Boolean(image) && !brokenImages.has(personKey)}
						<a class="person-card" href={person.href}>
							<span class="poster-art" class:is-followed={person.followed}>
								{#if showImage}
									<img
										src={image}
										srcset={imageLarge ? `${image} 185w, ${imageLarge} 342w` : undefined}
										sizes="96px"
										alt={person.name}
										width="96"
										height="96"
										loading="lazy"
										decoding="async"
										onerror={() => markImageBroken(personKey)}
									/>
								{:else}
									<span
										class="poster-fallback is-avatar"
										style:background={avatarFallbackBackground(person.name)}
										aria-hidden="true"
									>
										<span class="person-avatar-initials">{avatarInitials(person.name)}</span>
									</span>
								{/if}
							</span>
							<span class="poster-caption">
								<span class="poster-title">{person.name}</span>
								{#if person.meta}
									<span class="poster-sub">{person.meta}</span>
								{/if}
							</span>
						</a>
					{/each}
				</div>
			</div>

			{#if !headerNav && showNav && canNext}
				<button
					type="button"
					class="people-carousel-btn"
					aria-label="Next page"
					onclick={() => go(1)}
				>
					›
				</button>
			{/if}
		</div>
	</div>
{/if}

<style>
	.people-carousel.has-header-nav .section-heading {
		margin-bottom: 0.95rem;
	}

	.people-carousel-row {
		display: flex;
		align-items: flex-start;
		gap: 0.65rem;
	}

	.people-carousel-viewport {
		flex: 1;
		min-width: 0;
		overflow: hidden;
	}

	.people-carousel-viewport.is-touch-scroll {
		overflow-x: auto;
		overflow-y: hidden;
		overscroll-behavior-x: contain;
		scroll-snap-type: x mandatory;
		-webkit-overflow-scrolling: touch;
		scrollbar-width: none;
		padding-bottom: 0.2rem;
	}

	.people-carousel-viewport.is-touch-scroll::-webkit-scrollbar {
		display: none;
	}

	.people-carousel-viewport.is-touch-scroll .people-grid > .person-card {
		scroll-snap-align: start;
	}

	.people-carousel .poster-caption {
		width: 100%;
		align-items: center;
		min-height: 2.55rem;
		padding: 0;
		gap: 0.12rem;
	}

	.people-carousel .poster-title {
		min-height: 0;
		width: 100%;
		text-align: center;
	}

	.people-carousel .poster-sub {
		width: 100%;
		text-align: center;
	}
</style>
