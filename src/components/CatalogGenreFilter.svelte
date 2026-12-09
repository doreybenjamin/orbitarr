<script lang="ts">
	import { describeCatalogGenres } from '../lib/catalog/filters';

	interface Props {
		genres: string[];
		selectedGenres: string[];
	}

	let { genres, selectedGenres }: Props = $props();

	let root = $state<HTMLDivElement | null>(null);
	let pickerOpen = $state(false);

	const summary = $derived(describeCatalogGenres(selectedGenres));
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

	function isSelected(genre: string): boolean {
		return selectedGenres.some((item) => item.toLowerCase() === genre.toLowerCase());
	}

	function submitSelection(next: string[]) {
		const form = parentForm();
		if (!form) {
			return;
		}
		for (const input of form.querySelectorAll<HTMLInputElement>('input[name="genre"]')) {
			input.remove();
		}
		for (const genre of next) {
			const input = document.createElement('input');
			input.type = 'hidden';
			input.name = 'genre';
			input.value = genre;
			form.appendChild(input);
		}
		pickerOpen = false;
		form.requestSubmit();
	}

	function toggleGenre(genre: string) {
		const next = isSelected(genre)
			? selectedGenres.filter((item) => item.toLowerCase() !== genre.toLowerCase())
			: [...selectedGenres, genre];
		submitSelection(next);
	}

	function clearGenres() {
		submitSelection([]);
	}
</script>

<div class="catalog-genre-filter" bind:this={root}>
	{#each selectedGenres as genre (genre)}
		<input type="hidden" name="genre" value={genre} />
	{/each}
	<button
		type="button"
		class="ui-select catalog-genre-trigger"
		aria-haspopup="listbox"
		aria-expanded={showPickerList}
		aria-controls="catalog-genre-picker-list"
		onclick={() => {
			pickerOpen = !pickerOpen;
		}}
	>
		<span class="catalog-genre-trigger-label">{summary}</span>
	</button>
	{#if showPickerList}
		<ul id="catalog-genre-picker-list" class="catalog-genre-picker-list" role="listbox" aria-label="Genres" aria-multiselectable="true">
			<li>
				<button
					type="button"
					class="catalog-genre-picker-item"
					class:is-active={selectedGenres.length === 0}
					role="option"
					aria-selected={selectedGenres.length === 0}
					onclick={clearGenres}
				>
					All
				</button>
			</li>
			{#each genres as genre (genre)}
				<li>
					<button
						type="button"
						class="catalog-genre-picker-item catalog-genre-picker-check"
						class:is-active={isSelected(genre)}
						role="option"
						aria-selected={isSelected(genre)}
						onclick={() => toggleGenre(genre)}
					>
						<span class="catalog-genre-picker-box" aria-hidden="true">{isSelected(genre) ? '✓' : ''}</span>
						<span>{genre}</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>
