<script lang="ts">
	import { untrack, type Snippet } from 'svelte';

	interface Props {
		type: 'movie' | 'series';
		tmdbId: number;
		hidden?: boolean;
		compact?: boolean;
		removeAfter?: 'hide' | 'unhide';
		children?: Snippet;
	}

	let {
		type,
		tmdbId,
		hidden = false,
		compact = false,
		removeAfter = 'hide',
		children,
	}: Props = $props();
	let pending = $state(false);
	let isHidden = $state(untrack(() => hidden));
	let gone = $state(false);
	let error = $state('');

	async function toggle(event: MouseEvent) {
		event.preventDefault();
		event.stopPropagation();
		if (pending) {
			return;
		}
		pending = true;
		error = '';
		const next = !isHidden;
		try {
			const response = await fetch('/api/media/hide', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ type, tmdbId, hidden: next }),
			});
			const body = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
			if (!response.ok || !body?.ok) {
				error = body?.error ?? 'Could not update';
				return;
			}
			isHidden = next;
			if (compact && ((removeAfter === 'hide' && next) || (removeAfter === 'unhide' && !next))) {
				gone = true;
			}
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}
</script>

{#if !gone}
	<div class={compact ? 'poster-with-action' : 'space-y-2'}>
		{#if children}
			{@render children()}
		{/if}
		<button
			class={compact ? 'hide-title-btn' : 'ui-btn-line'}
			type="button"
			disabled={pending}
			onclick={toggle}
		>
			{pending ? '…' : isHidden ? 'Show' : 'Hide'}
		</button>
		{#if error}
			<p class={compact ? 'hide-title-error' : 'text-sm text-orbitarr-danger'} role="alert">{error}</p>
		{/if}
	</div>
{/if}
