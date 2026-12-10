<script lang="ts">
	import { untrack } from 'svelte';
	import type { ArrKind, ArrSnapshot, ArrTag, QualityProfile } from '../lib/arr/public';

	interface Props {
		type: ArrKind;
		title: string;
		initial: ArrSnapshot;
	}

	let { type, title, initial }: Props = $props();

	let name = $state(
		untrack(() => initial.instance?.name ?? (type === 'radarr' ? 'Radarr' : 'Sonarr')),
	);
	let baseUrl = $state(untrack(() => initial.instance?.baseUrl ?? ''));
	let apiKey = $state('');
	let defaultRootFolderPath = $state(untrack(() => initial.instance?.defaultRootFolderPath ?? ''));
	let enabled = $state(untrack(() => initial.instance?.enabled ?? true));
	let snapshot = $state.raw(untrack(() => initial));
	let status = $state('');
	let error = $state('');
	let pending = $state(false);

	async function readError(response: Response): Promise<string> {
		const body = (await response.json().catch(() => null)) as { error?: string } | null;
		return body?.error ?? `Request failed (${response.status})`;
	}

	async function refreshSnapshot() {
		const response = await fetch(`/api/arr/${type}`);
		if (response.ok) {
			snapshot = (await response.json()) as ArrSnapshot;
		}
	}

	async function save() {
		pending = true;
		error = '';
		status = '';
		try {
			const saveResponse = await fetch(`/api/arr/${type}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					name,
					baseUrl,
					apiKey: apiKey || undefined,
					defaultRootFolderPath: defaultRootFolderPath || null,
					enabled,
				}),
			});
			if (!saveResponse.ok) {
				error = await readError(saveResponse);
				return;
			}
			apiKey = '';
			const testResponse = await fetch(`/api/arr/${type}/test`, { method: 'POST' });
			const testBody = (await testResponse.json().catch(() => null)) as {
				ok?: boolean;
				version?: string | null;
				error?: string | null;
			} | null;
			await refreshSnapshot();
			if (!testResponse.ok || !testBody?.ok) {
				error = testBody?.error ?? (await readError(testResponse));
				status = 'Saved, but the connection test failed.';
				return;
			}
			status = `Saved and connected${testBody.version ? ` (v${testBody.version})` : ''}.`;
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}

	async function test() {
		pending = true;
		error = '';
		status = '';
		try {
			const payload = apiKey.trim() || !snapshot.instance ? { baseUrl, apiKey } : {};
			const response = await fetch(`/api/arr/${type}/test`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(payload),
			});
			const body = (await response.json().catch(() => null)) as {
				ok?: boolean;
				version?: string | null;
				error?: string | null;
				catalog?: { qualityProfiles: QualityProfile[]; tags: ArrTag[] } | null;
			} | null;
			if (!response.ok || !body?.ok) {
				error = body?.error ?? 'Could not connect';
				return;
			}
			if (body.catalog) {
				snapshot = {
					instance: snapshot.instance
						? {
								...snapshot.instance,
								lastTestOk: true,
								lastTestError: null,
								version: body.version ?? snapshot.instance.version,
								lastTestedAt: new Date().toISOString(),
							}
						: snapshot.instance,
					qualityProfiles: body.catalog.qualityProfiles,
					tags: body.catalog.tags,
				};
				status = `Connected${body.version ? ` (v${body.version})` : ''}. Profiles and tags refreshed.`;
			} else {
				status = `Connected${body.version ? ` (v${body.version})` : ''}. Save to store the API key.`;
			}
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}
</script>

<section class="ui-panel mb-6 space-y-4">
	<div class="space-y-2">
		<h2 class="text-xl font-semibold tracking-tight">{title}</h2>
		<p class="text-sm text-orbitarr-muted">
			API keys are stored in the database, encrypted at rest, and are never returned to the browser.
			There is no environment variable for these keys. The test uses
			the official endpoint <code class="text-orbitarr-paper">/api/v3/system/status</code>.
		</p>
	</div>
	<label class="block max-w-lg space-y-2">
		<span class="text-sm text-orbitarr-muted">Name</span>
		<input class="ui-input" type="text" bind:value={name} />
	</label>
	<label class="block max-w-lg space-y-2">
		<span class="text-sm text-orbitarr-muted">Base URL</span>
		<input
			class="ui-input"
			type="url"
			placeholder="https://example.invalid"
			required
			bind:value={baseUrl}
		/>
	</label>
	<label class="block max-w-lg space-y-2">
		<span class="text-sm text-orbitarr-muted">API key</span>
		<input
			class="ui-input"
			type="password"
			autocomplete="off"
			placeholder={snapshot.instance ? 'Leave blank to keep the current key' : ''}
			bind:value={apiKey}
		/>
	</label>
	<label class="block max-w-lg space-y-2">
		<span class="text-sm text-orbitarr-muted">Default root folder (optional)</span>
		<input class="ui-input" type="text" bind:value={defaultRootFolderPath} />
	</label>
	<label class="flex items-center gap-2 text-sm">
		<input type="checkbox" bind:checked={enabled} />
		Enabled
	</label>
	<div class="flex flex-wrap gap-3">
		<button class="ui-btn" type="button" disabled={pending} onclick={save}>
			{pending ? 'Working…' : 'Save and test'}
		</button>
		<button class="ui-btn-line" type="button" disabled={pending} onclick={test}>
			Test connection
		</button>
	</div>
	{#if status}
		<p class="text-sm text-orbitarr-ok">{status}</p>
	{/if}
	{#if error}
		<p class="text-sm text-orbitarr-danger" role="alert">{error}</p>
	{/if}
	{#if snapshot.instance}
		<p class="text-sm text-orbitarr-muted">
			Last test:
			{snapshot.instance.lastTestOk === true
				? 'ok'
				: snapshot.instance.lastTestOk === false
					? 'failed'
					: 'never'}
			{#if snapshot.instance.version}
				· v{snapshot.instance.version}
			{/if}
		</p>
	{/if}
	<div class="grid gap-6 sm:grid-cols-2">
		<div>
			<h3 class="mb-2 text-sm text-orbitarr-muted">Quality profiles</h3>
			{#if snapshot.qualityProfiles.length === 0}
				<p class="text-sm text-orbitarr-muted">None cached. Save and test to import them.</p>
			{:else}
				<ul class="space-y-1 text-sm">
					{#each snapshot.qualityProfiles as profile (profile.externalId ?? profile.name)}
						<li>{profile.name}</li>
					{/each}
				</ul>
			{/if}
		</div>
		<div>
			<h3 class="mb-2 text-sm text-orbitarr-muted">Tags</h3>
			{#if snapshot.tags.length === 0}
				<p class="text-sm text-orbitarr-muted">None cached yet.</p>
			{:else}
				<ul class="space-y-1 text-sm">
					{#each snapshot.tags as tag (tag.externalId ?? tag.label)}
						<li>{tag.label}</li>
					{/each}
				</ul>
			{/if}
		</div>
	</div>
</section>
