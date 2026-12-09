<script lang="ts">
	interface Props {
		type: 'movie' | 'series';
		tmdbId: number;
		qualityProfileId: string;
		tagIds?: string[];
	}

	let { type, tmdbId, qualityProfileId, tagIds = [] }: Props = $props();
	let pending = $state(false);
	let done = $state(false);
	let error = $state('');

	const label = $derived(type === 'movie' ? 'Add to Radarr' : 'Add to Sonarr');

	async function addNow(event: MouseEvent) {
		event.preventDefault();
		event.stopPropagation();
		if (!qualityProfileId || pending || done) {
			return;
		}
		pending = true;
		error = '';
		try {
			const response = await fetch('/api/media/add', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ type, tmdbId, qualityProfileId, tagIds }),
			});
			const body = (await response.json().catch(() => null)) as {
				ok?: boolean;
				result?: string;
				error?: string;
			} | null;
			if (!response.ok || !body?.ok) {
				error = body?.error ?? 'Could not add';
				return;
			}
			done = true;
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}
</script>

<div class="quick-add">
	<button class="quick-add-btn" type="button" disabled={pending || done} onclick={addNow}>
		{done ? 'Added' : pending ? 'Adding…' : label}
	</button>
	{#if error}
		<p class="quick-add-error" role="alert">{error}</p>
	{/if}
</div>
