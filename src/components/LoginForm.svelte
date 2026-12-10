<script lang="ts">
	let username = $state('');
	let password = $state('');
	let error = $state('');
	let pending = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		pending = true;
		error = '';
		try {
			const response = await fetch('/api/auth/login', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ username, password }),
			});
			const body = (await response.json().catch(() => null)) as { error?: string } | null;
			if (!response.ok) {
				error = body?.error ?? 'Could not connect';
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
		<span class="text-sm text-orbitarr-muted">Username</span>
		<input
			class="ui-input"
			type="text"
			name="username"
			autocomplete="username"
			autocapitalize="none"
			spellcheck="false"
			maxlength="64"
			required
			bind:value={username}
		/>
	</label>
	<label class="block space-y-2">
		<span class="text-sm text-orbitarr-muted">Password</span>
		<input
			class="ui-input"
			type="password"
			name="password"
			autocomplete="current-password"
			required
			bind:value={password}
		/>
	</label>
	{#if error}
		<p class="text-sm text-orbitarr-danger" role="alert">{error}</p>
	{/if}
	<button class="ui-btn" type="submit" disabled={pending}>
		{pending ? 'Signing in…' : 'Sign in'}
	</button>
</form>
