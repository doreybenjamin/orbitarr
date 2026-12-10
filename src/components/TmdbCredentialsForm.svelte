<script lang="ts">
	type Slot = { source: 'environment' | 'database' | 'missing'; configured: boolean };

	interface Props {
		accessToken: Slot;
		apiKey: Slot;
	}

	let { accessToken, apiKey }: Props = $props();

	let token = $state('');
	let key = $state('');
	let status = $state('');
	let error = $state('');
	let pending = $state(false);

	const tokenLocked = $derived(accessToken.source === 'environment');
	const keyLocked = $derived(apiKey.source === 'environment');

	function slotLabel(slot: Slot): string {
		if (slot.source === 'environment') return 'Defined by environment';
		if (slot.source === 'database') return 'Saved in the database (encrypted)';
		return 'Not set';
	}

	async function readError(response: Response): Promise<string> {
		const body = (await response.json().catch(() => null)) as { error?: string } | null;
		return body?.error ?? `Request failed (${response.status})`;
	}

	async function save() {
		pending = true;
		error = '';
		status = '';
		try {
			const response = await fetch('/api/settings/tmdb-credentials', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					accessToken: tokenLocked ? undefined : token,
					apiKey: keyLocked ? undefined : key,
				}),
			});
			if (!response.ok) {
				error = await readError(response);
				return;
			}
			token = '';
			key = '';
			status = 'Saved. The values stay on the server and are not shown again.';
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}

	async function clearStored(which: 'accessToken' | 'apiKey') {
		pending = true;
		error = '';
		status = '';
		try {
			const response = await fetch('/api/settings/tmdb-credentials', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(
					which === 'accessToken' ? { clearAccessToken: true } : { clearApiKey: true },
				),
			});
			if (!response.ok) {
				error = await readError(response);
				return;
			}
			status = 'Stored credential removed.';
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}

	async function testConnection() {
		pending = true;
		error = '';
		status = '';
		try {
			const response = await fetch('/api/settings/tmdb-credentials/test', { method: 'POST' });
			const body = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
			if (!response.ok || !body?.ok) {
				error = body?.error ?? 'TMDB test failed';
				return;
			}
			status = 'TMDB accepted the credential.';
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}
</script>

<div class="space-y-4">
	<p class="text-sm text-orbitarr-muted">
		TMDB credentials are optional in the environment. If a variable is set, it wins and cannot be edited
		here. Otherwise the household value is stored encrypted and never sent back to the browser.
	</p>
	<label class="block max-w-lg space-y-2">
		<span class="text-sm text-orbitarr-muted">v4 read access token</span>
		<input
			class="ui-input"
			type="password"
			autocomplete="off"
			disabled={tokenLocked || pending}
			placeholder={tokenLocked ? 'Defined by environment' : 'Leave blank to keep the saved token'}
			bind:value={token}
			aria-label="TMDB v4 access token"
		/>
		<p class="text-sm text-orbitarr-muted">{slotLabel(accessToken)}</p>
	</label>
	<label class="block max-w-lg space-y-2">
		<span class="text-sm text-orbitarr-muted">v3 API key</span>
		<input
			class="ui-input"
			type="password"
			autocomplete="off"
			disabled={keyLocked || pending}
			placeholder={keyLocked ? 'Defined by environment' : 'Leave blank to keep the saved key'}
			bind:value={key}
			aria-label="TMDB v3 API key"
		/>
		<p class="text-sm text-orbitarr-muted">{slotLabel(apiKey)}. Used only when no v4 token is available.</p>
	</label>
	<div class="flex flex-wrap gap-3">
		<button class="ui-btn" type="button" disabled={pending || (tokenLocked && keyLocked)} onclick={save}>
			{pending ? 'Working…' : 'Save TMDB credentials'}
		</button>
		<button class="ui-btn-line" type="button" disabled={pending} onclick={testConnection}>Test TMDB</button>
		{#if accessToken.source === 'database'}
			<button class="ui-btn-line" type="button" disabled={pending} onclick={() => clearStored('accessToken')}>
				Remove saved token
			</button>
		{/if}
		{#if apiKey.source === 'database'}
			<button class="ui-btn-line" type="button" disabled={pending} onclick={() => clearStored('apiKey')}>
				Remove saved key
			</button>
		{/if}
	</div>
	{#if status}
		<p class="text-sm text-orbitarr-ok" role="status">{status}</p>
	{/if}
	{#if error}
		<p class="text-sm text-orbitarr-danger" role="alert">{error}</p>
	{/if}
</div>
