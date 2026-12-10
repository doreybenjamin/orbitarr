<script lang="ts">
	import { formatVoteAverage } from '../lib/format';
	type SearchScope = 'all' | 'talent' | 'movie' | 'series';

	type TalentHit = {
		kind: 'talent';
		tmdbId: number;
		name: string;
		knownForDepartment: string | null;
		knownForTitles: string[];
		profilePath: string | null;
		followed: boolean;
	};

	type MediaHit = {
		kind: 'movie' | 'series';
		tmdbId: number;
		title: string;
		originalTitle: string | null;
		year: string | null;
		posterPath: string | null;
		voteAverage: number | null;
	};

	type SearchHit = TalentHit | MediaHit;

	interface Props {
		compact?: boolean;
		initialQuery?: string;
		initialScope?: SearchScope;
	}

	let { compact = false, initialQuery = '', initialScope = 'all' }: Props = $props();

	const scopes: Array<{ value: SearchScope; label: string }> = [
		{ value: 'all', label: 'All' },
		{ value: 'talent', label: 'Talents' },
		{ value: 'movie', label: 'Movies' },
		{ value: 'series', label: 'Series' },
	];

	let query = $state(initialQuery);
	let scope = $state<SearchScope>(initialScope);
	let results = $state.raw<SearchHit[]>([]);
	let page = $state(1);
	let hasMore = $state(false);
	let totalResults = $state(0);
	let error = $state('');
	let prepareError = $state('');
	let pending = $state(false);
	let loadingMore = $state(false);
	let preparingKey = $state<string | null>(null);
	let open = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let abort: AbortController | undefined;

	const compactLimit = 8;
	const compactHits = $derived(results.slice(0, compactLimit));
	const showMoreLink = $derived(
		compact && query.trim().length >= 2 && (results.length > compactLimit || hasMore),
	);
	const moreSearchHref = $derived(
		`/search?q=${encodeURIComponent(query.trim())}&type=${encodeURIComponent(scope)}`,
	);

	function poster(path: string | null): string | null {
		if (!path || !path.startsWith('/')) return null;
		return `https://image.tmdb.org/t/p/w185${path}`;
	}

	function hitKey(hit: SearchHit): string {
		return `${hit.kind}:${hit.tmdbId}`;
	}

	function talentMeta(person: TalentHit): string {
		const association =
			person.knownForTitles.length > 0
				? person.knownForTitles.join(', ')
				: (person.knownForDepartment ?? 'Talent');
		return person.followed ? `${association} · Following` : association;
	}

	function mediaMeta(item: MediaHit): string {
		const parts = [item.kind === 'movie' ? 'Movie' : 'Series', item.year, item.originalTitle].filter(Boolean);
		return parts.join(' · ');
	}

	function mediaRating(item: MediaHit): string | null {
		return formatVoteAverage(item.voteAverage);
	}

	function mediaHref(item: MediaHit): string {
		return item.kind === 'movie' ? `/movies/${item.tmdbId}` : `/series/${item.tmdbId}`;
	}

	function talentHref(tmdbId: number): string {
		return `/talent/${tmdbId}`;
	}

	async function search(nextPage = 1, append = false) {
		abort?.abort();
		const trimmed = query.trim();
		if (trimmed.length < 2) {
			results = [];
			page = 1;
			hasMore = false;
			totalResults = 0;
			pending = false;
			loadingMore = false;
			open = false;
			return;
		}

		if (append) {
			loadingMore = true;
		} else {
			pending = true;
			open = compact;
		}
		error = '';
		prepareError = '';

		const controller = new AbortController();
		abort = controller;
		try {
			const params = new URLSearchParams({
				q: trimmed,
				type: scope,
				page: String(nextPage),
			});
			const response = await fetch(`/api/search?${params.toString()}`, {
				signal: controller.signal,
			});
			const body = (await response.json().catch(() => null)) as
				| {
						results?: SearchHit[];
						page?: number;
						hasMore?: boolean;
						totalResults?: number;
						error?: string;
				  }
				| null;
			if (!response.ok) {
				error = body?.error ?? 'Search failed';
				if (!append) results = [];
				return;
			}
			const nextResults = body?.results ?? [];
			results = append ? [...results, ...nextResults] : nextResults;
			page = body?.page ?? nextPage;
			hasMore = Boolean(body?.hasMore);
			totalResults = body?.totalResults ?? nextResults.length;
			open = compact;
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') {
				return;
			}
			error = 'Network error';
		} finally {
			if (abort === controller) {
				pending = false;
				loadingMore = false;
			}
		}
	}

	function onInput() {
		prepareError = '';
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => {
			void search(1, false);
		}, 300);
	}

	function setScope(next: SearchScope) {
		if (scope === next) return;
		scope = next;
		if (query.trim().length >= 2) {
			void search(1, false);
		}
	}

	function isModifiedClick(event: MouseEvent): boolean {
		return event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
	}

	async function openTalent(event: MouseEvent, tmdbId: number) {
		if (isModifiedClick(event)) return;
		event.preventDefault();
		const key = `talent:${tmdbId}`;
		if (preparingKey !== null) return;

		preparingKey = key;
		prepareError = '';
		try {
			const response = await fetch('/api/talent/prepare', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ tmdbId }),
			});
			const body = (await response.json().catch(() => null)) as
				| { url?: string; error?: string }
				| null;
			if (!response.ok) {
				prepareError =
					typeof body?.error === 'string' ? body.error : 'Could not open this person';
				return;
			}
			const url = body?.url;
			if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//')) {
				prepareError = 'Invalid server response';
				return;
			}
			window.location.assign(url);
		} catch {
			prepareError = 'Network error';
		} finally {
			if (preparingKey === key) {
				preparingKey = null;
			}
		}
	}

	async function openMedia(event: MouseEvent, item: MediaHit) {
		if (isModifiedClick(event)) return;
		event.preventDefault();
		const key = hitKey(item);
		if (preparingKey !== null) return;

		preparingKey = key;
		prepareError = '';
		try {
			const response = await fetch('/api/media/prepare', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ type: item.kind, tmdbId: item.tmdbId }),
			});
			const body = (await response.json().catch(() => null)) as
				| { url?: string; error?: string }
				| null;
			if (!response.ok) {
				prepareError =
					typeof body?.error === 'string' ? body.error : 'Could not open this title';
				return;
			}
			const url = body?.url;
			if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//')) {
				prepareError = 'Invalid server response';
				return;
			}
			window.location.assign(url);
		} catch {
			prepareError = 'Network error';
		} finally {
			if (preparingKey === key) {
				preparingKey = null;
			}
		}
	}

	function searchRoot(node: HTMLElement) {
		function handle(event: MouseEvent) {
			if (event.target instanceof Node && !node.contains(event.target)) {
				open = false;
			}
		}
		window.addEventListener('click', handle);
		return () => window.removeEventListener('click', handle);
	}

	$effect(() => {
		if (initialQuery.trim().length >= 2) {
			void search(1, false);
		}
	});
</script>

<div class={compact ? 'search-header' : 'space-y-6'} {@attach searchRoot}>
	<div class={compact ? 'block' : 'block max-w-3xl space-y-4'}>
		<label class="block">
			<span class={compact ? 'sr-only' : 'text-sm text-orbitarr-muted'}>
				Search for a person, a movie, or a series
			</span>
			<input
				class="ui-input"
				type="search"
				placeholder="Person, movie, series… Parasite, Oldboy, 寄生虫"
				autocomplete="off"
				bind:value={query}
				oninput={onInput}
				onfocus={() => {
					if (compact && (results.length > 0 || pending || error)) open = true;
				}}
			/>
		</label>
		{#if !compact}
			<p class="text-sm text-orbitarr-muted">
				TMDb search: translated titles, original names, and local scripts (中文, 한글…).
			</p>
			<div class="search-tabs" role="tablist" aria-label="Search type">
				{#each scopes as option (option.value)}
					<button
						type="button"
						class={['search-tab', scope === option.value && 'is-active']}
						aria-selected={scope === option.value}
						onclick={() => setScope(option.value)}
					>
						{option.label}
					</button>
				{/each}
			</div>
		{/if}
	</div>

	{#if compact && open}
		<div class="search-dropdown">
			{#if pending}
				<p class="px-4 py-3 text-sm text-orbitarr-muted">Searching…</p>
			{/if}
			{#if error}
				<p class="px-4 py-3 text-sm text-orbitarr-danger" role="alert">{error}</p>
			{/if}
			{#if prepareError}
				<p class="px-4 py-3 text-sm text-orbitarr-danger" role="alert">{prepareError}</p>
			{/if}
			{#if !pending && compactHits.length === 0 && query.trim().length >= 2 && !error}
				<p class="px-4 py-3 text-sm text-orbitarr-muted">No results</p>
			{/if}
			{#each compactHits as hit (hitKey(hit))}
				{#if hit.kind === 'talent'}
					<a
						class="search-hit"
						href={talentHref(hit.tmdbId)}
						aria-busy={preparingKey === hitKey(hit)}
						onclick={(event) => openTalent(event, hit.tmdbId)}
					>
						{#if poster(hit.profilePath)}
							<img src={poster(hit.profilePath)} alt="" width="40" height="60" />
						{:else}
							<span class="search-hit-fallback" aria-hidden="true"></span>
						{/if}
						<span>
							<span class="search-hit-name">{hit.name}</span>
							<span class="search-hit-meta">
								{#if preparingKey === hitKey(hit)}
									Preparing…
								{:else}
									{talentMeta(hit)}
								{/if}
							</span>
						</span>
					</a>
				{:else}
					<a
						class="search-hit"
						href={mediaHref(hit)}
						aria-busy={preparingKey === hitKey(hit)}
						onclick={(event) => openMedia(event, hit)}
					>
						{#if poster(hit.posterPath)}
							<img src={poster(hit.posterPath)} alt="" width="40" height="60" />
						{:else}
							<span class="search-hit-fallback" aria-hidden="true"></span>
						{/if}
						<span>
							<span class="search-hit-name">{hit.title}</span>
							<span class="search-hit-meta">
								{#if preparingKey === hitKey(hit)}
									Preparing…
								{:else}
									{mediaMeta(hit)}
								{/if}
							</span>
						</span>
					</a>
				{/if}
			{/each}
			{#if showMoreLink}
				<a class="search-more-link" href={moreSearchHref}>More results</a>
			{/if}
		</div>
	{:else if !compact}
		{#if pending}
			<p class="text-sm text-orbitarr-muted">Searching…</p>
		{/if}
		{#if error}
			<p class="text-sm text-orbitarr-danger" role="alert">{error}</p>
		{/if}
		{#if prepareError}
			<p class="text-sm text-orbitarr-danger" role="alert">{prepareError}</p>
		{/if}
		{#if results.length > 0}
			<p class="text-sm text-orbitarr-muted">
				{totalResults.toLocaleString('en')} result{totalResults === 1 ? '' : 's'}
			</p>
			<div class="poster-grid">
				{#each results as hit (hitKey(hit))}
					{#if hit.kind === 'talent'}
						<a
							class="person-card"
							href={talentHref(hit.tmdbId)}
							aria-busy={preparingKey === hitKey(hit)}
							onclick={(event) => openTalent(event, hit.tmdbId)}
						>
							<span class="poster-art">
								{#if poster(hit.profilePath)}
									<img
										src={poster(hit.profilePath)}
										alt={hit.name}
										width="185"
										height="278"
										loading="lazy"
										decoding="async"
									/>
								{:else}
									<span class="poster-fallback" aria-hidden="true"></span>
								{/if}
							</span>
							<span class="poster-caption">
								<span class="poster-title">{hit.name}</span>
								<span class="poster-sub">
									{#if preparingKey === hitKey(hit)}
										Preparing…
									{:else}
										{talentMeta(hit)}
									{/if}
								</span>
							</span>
						</a>
					{:else}
						<a
							class="poster-card"
							href={mediaHref(hit)}
							aria-busy={preparingKey === hitKey(hit)}
							onclick={(event) => openMedia(event, hit)}
						>
							<span class="poster-art">
								{#if poster(hit.posterPath)}
									<img
										src={poster(hit.posterPath)}
										alt={hit.title}
										width="185"
										height="278"
										loading="lazy"
										decoding="async"
									/>
								{:else}
									<span class="poster-fallback" aria-hidden="true"></span>
								{/if}
								{#if mediaRating(hit)}
									<span class="poster-rating" aria-label={`Rating ${mediaRating(hit)}`}>
										{mediaRating(hit)}
									</span>
								{/if}
							</span>
							<span class="poster-caption">
								<span class="poster-title">{hit.title}</span>
								<span class="poster-sub">
									{#if preparingKey === hitKey(hit)}
										Preparing…
									{:else}
										{mediaMeta(hit)}
									{/if}
								</span>
							</span>
						</a>
					{/if}
				{/each}
			</div>
			{#if hasMore}
				<button
					class="ui-btn"
					type="button"
					disabled={loadingMore}
					onclick={() => void search(page + 1, true)}
				>
					{loadingMore ? 'Loading…' : 'Load more results'}
				</button>
			{/if}
		{:else if query.trim().length >= 2 && !pending && !error}
			<p class="text-sm text-orbitarr-muted">No results for “{query.trim()}”.</p>
		{/if}
	{/if}
</div>
