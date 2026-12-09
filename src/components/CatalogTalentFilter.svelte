<script lang="ts">
	import { filterTalentsByQuery, resolveTalentTmdbIdFromSearch } from '../lib/catalog/filters';

	interface TalentOption {
		tmdbId: number;
		name: string;
	}

	interface Props {
		talents: TalentOption[];
		selectedTmdbId: number | null;
	}

	let { talents, selectedTmdbId }: Props = $props();

	let root = $state<HTMLDivElement | null>(null);
	let pickerOpen = $state(false);
	let query = $state(
		selectedTmdbId != null
			? (talents.find((talent) => talent.tmdbId === selectedTmdbId)?.name ?? '')
			: '',
	);

	const filteredTalents = $derived(filterTalentsByQuery(talents, query));
	const showClearOption = $derived(selectedTmdbId != null || query.trim().length > 0);
	const showPickerList = $derived(pickerOpen);

	$effect(() => {
		if (!pickerOpen) {
			return;
		}
		const onPointerDown = (event: PointerEvent) => {
			if (!root?.contains(event.target as Node)) {
				pickerOpen = false;
			}
		};
		document.addEventListener('pointerdown', onPointerDown);
		return () => document.removeEventListener('pointerdown', onPointerDown);
	});

	function parentForm(): HTMLFormElement | null {
		return root?.closest('form') ?? null;
	}

	function submitTalent(tmdbId: number | null, label = '') {
		const form = parentForm();
		if (!form) {
			return;
		}
		const hidden = form.querySelector<HTMLInputElement>('input[name="talent"]');
		if (!hidden) {
			return;
		}
		hidden.value = tmdbId != null ? String(tmdbId) : '';
		query = label;
		pickerOpen = false;
		form.requestSubmit();
	}

	function pickTalent(talent: TalentOption) {
		submitTalent(talent.tmdbId, talent.name);
	}

	function clearTalent() {
		submitTalent(null, '');
	}

	function onSearchKeydown(event: KeyboardEvent) {
		if (event.key !== 'Enter') {
			return;
		}
		event.preventDefault();
		const resolved = resolveTalentTmdbIdFromSearch(talents, query);
		if (resolved != null) {
			const match = talents.find((talent) => talent.tmdbId === resolved);
			submitTalent(resolved, match?.name ?? query.trim());
			return;
		}
		if (filteredTalents.length === 1) {
			pickTalent(filteredTalents[0]!);
		}
	}
</script>

<div class="catalog-talent-filter" bind:this={root}>
	<input type="hidden" name="talent" value={selectedTmdbId ?? ''} />
	<input
		class="ui-input catalog-filter-search"
		type="search"
		value={query}
		placeholder="Search for a person…"
		autocomplete="off"
		aria-controls="catalog-talent-picker-list"
		aria-expanded={showPickerList}
		onfocus={() => {
			pickerOpen = true;
		}}
		oninput={(event) => {
			query = (event.currentTarget as HTMLInputElement).value;
			pickerOpen = true;
		}}
		onkeydown={onSearchKeydown}
	/>
	{#if showPickerList}
	<ul id="catalog-talent-picker-list" class="catalog-talent-picker-list" role="listbox" aria-label="Followed people">
		{#if showClearOption}
			<li>
				<button
					type="button"
					class="catalog-talent-picker-item"
					class:is-active={selectedTmdbId == null}
					role="option"
					aria-selected={selectedTmdbId == null}
					onclick={clearTalent}
				>
					All people
				</button>
			</li>
		{/if}
		{#each filteredTalents as talent (talent.tmdbId)}
			<li>
				<button
					type="button"
					class="catalog-talent-picker-item"
					class:is-active={selectedTmdbId === talent.tmdbId}
					role="option"
					aria-selected={selectedTmdbId === talent.tmdbId}
					onclick={() => pickTalent(talent)}
				>
					{talent.name}
				</button>
			</li>
		{:else}
			<li class="catalog-talent-picker-empty">No one matches “{query.trim()}”</li>
		{/each}
	</ul>
	{/if}
</div>
