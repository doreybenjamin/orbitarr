<script lang="ts">
	interface Props {
		talentId: string | null;
		tmdbId: number;
		followed: boolean;
	}

	let { talentId, tmdbId, followed }: Props = $props();

	let isFollowed = $derived(followed);
	let currentTalentId = $derived(talentId);
	let status = $state('');
	let error = $state('');
	let pending = $state(false);

	async function readError(response: Response): Promise<string> {
		const body = (await response.json().catch(() => null)) as { error?: string } | null;
		return body?.error ?? `Request failed (${response.status})`;
	}

	async function followNow() {
		pending = true;
		error = '';
		status = '';
		try {
			const response = await fetch('/api/talent/follow', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ tmdbId }),
			});
			if (!response.ok) {
				error = await readError(response);
				return;
			}
			window.location.reload();
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}

	async function unfollowNow() {
		if (!currentTalentId) return;
		pending = true;
		error = '';
		try {
			const response = await fetch(`/api/talent/${currentTalentId}/follow`, { method: 'DELETE' });
			if (!response.ok) {
				error = await readError(response);
				return;
			}
			window.location.reload();
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}
</script>

<div class="space-y-3">
	{#if !isFollowed}
		<button class="ui-btn" type="button" disabled={pending} onclick={followNow}>
			{pending ? '…' : 'Follow'}
		</button>
	{:else}
		<button class="ui-btn-line" type="button" disabled={pending} onclick={unfollowNow}>
			Unfollow
		</button>
	{/if}
	{#if status}
		<p class="text-sm text-orbitarr-ok">{status}</p>
	{/if}
	{#if error}
		<p class="text-sm text-orbitarr-danger" role="alert">{error}</p>
	{/if}
</div>
