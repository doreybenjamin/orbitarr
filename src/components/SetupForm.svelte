<script lang="ts">
	let password = $state('');
	let confirm = $state('');
	let error = $state('');
	let pending = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		if (password !== confirm) {
			error = 'The two passwords do not match';
			return;
		}
		pending = true;
		try {
			const response = await fetch('/api/auth/setup', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ password }),
			});
			const body = (await response.json().catch(() => null)) as { error?: string } | null;
			if (!response.ok) {
				error = body?.error ?? 'Could not save the password';
				return;
			}
			window.location.assign('/');
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}
</script>

<form class="max-w-sm space-y-5" onsubmit={submit}>
	<label class="block space-y-2">
		<span class="text-sm text-orbitarr-muted">Password (8 characters or more)</span>
		<input
			class="ui-input"
			type="password"
			name="password"
			autocomplete="new-password"
			minlength="8"
			required
			bind:value={password}
		/>
	</label>
	<label class="block space-y-2">
		<span class="text-sm text-orbitarr-muted">Confirm password</span>
		<input
			class="ui-input"
			type="password"
			name="confirm"
			autocomplete="new-password"
			minlength="8"
			required
			bind:value={confirm}
		/>
	</label>
	{#if error}
		<p class="text-sm text-orbitarr-danger" role="alert">{error}</p>
	{/if}
	<button class="ui-btn" type="submit" disabled={pending}>
		{pending ? 'Saving…' : 'Set password'}
	</button>
</form>
