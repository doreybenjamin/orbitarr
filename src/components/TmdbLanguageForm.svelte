<script lang="ts">
	type LanguageOption = { code: string; label: string };
	type Source = 'saved' | 'env' | 'default';

	interface Props {
		language: string;
		source: Source;
		options: LanguageOption[];
	}

	let { language, source, options }: Props = $props();

	let selected = $state<string | undefined>(undefined);
	let status = $state('');
	let error = $state('');
	let pending = $state(false);

	const sourceNote = $derived(
		source === 'saved'
			? 'Saved for this household. It overrides TMDB_LANGUAGE.'
			: source === 'env'
				? 'Using the server default from TMDB_LANGUAGE. Save to keep a household choice.'
				: 'Using English (United States). Set TMDB_LANGUAGE on the server or save a choice here.',
	);

	async function readError(response: Response): Promise<string> {
		const body = (await response.json().catch(() => null)) as { error?: string } | null;
		return body?.error ?? `Request failed (${response.status})`;
	}

	async function save() {
		pending = true;
		error = '';
		status = '';
		try {
			const response = await fetch('/api/settings/tmdb-language', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ language: selected ?? language }),
			});
			if (!response.ok) {
				error = await readError(response);
				return;
			}
			status = 'Language saved. New TMDB requests use it. Cached titles stay until you refresh them.';
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}

	async function refreshCachedText() {
		pending = true;
		error = '';
		status = '';
		try {
			const response = await fetch('/api/settings/tmdb-language/refresh', { method: 'POST' });
			if (!response.ok) {
				error = await readError(response);
				return;
			}
			const sync = await fetch('/api/sync/now', { method: 'POST' });
			if (!sync.ok) {
				status = 'Refresh queued. Sync now did not finish; run it from the section below.';
				return;
			}
			status =
				'Refresh started. Cached titles, overviews, and biographies will be rewritten. Follows, hidden titles, and Radarr/Sonarr links are kept.';
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}
</script>

<div class="space-y-3">
	<label class="block max-w-lg space-y-2">
		<span class="text-sm text-orbitarr-muted">TMDB content language</span>
		<select
			class="ui-select"
			aria-label="TMDB content language"
			value={selected ?? language}
			onchange={(event) => {
				selected = event.currentTarget.value;
			}}
		>
			{#each options as option (option.code)}
				<option value={option.code}>{option.label}</option>
			{/each}
		</select>
	</label>
	<p class="text-sm text-orbitarr-muted">{sourceNote}</p>
	<p class="text-sm text-orbitarr-muted">
		Titles and overviews already stored keep their old language until you refresh them. That refresh does
		not remove follows, hidden titles, or Radarr/Sonarr links.
	</p>
	<div class="flex flex-wrap gap-3">
		<button class="ui-btn" type="button" disabled={pending} onclick={save}>
			{pending ? 'Working…' : 'Save language'}
		</button>
		<button class="ui-btn-line" type="button" disabled={pending} onclick={refreshCachedText}>
			Refresh cached text
		</button>
	</div>
	{#if status}
		<p class="text-sm text-orbitarr-ok" role="status">{status}</p>
	{/if}
	{#if error}
		<p class="text-sm text-orbitarr-danger" role="alert">{error}</p>
	{/if}
</div>
