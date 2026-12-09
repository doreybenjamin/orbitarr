<script lang="ts">
	import type { ArrSnapshot } from '../lib/arr/public';
	import ArrInstanceForm from './ArrInstanceForm.svelte';
	import SyncNow from './SyncNow.svelte';
	import TmdbCredentialsForm from './TmdbCredentialsForm.svelte';
	import TmdbLanguageForm from './TmdbLanguageForm.svelte';

	type JobRow = {
		id: string;
		jobType: string;
		status: string;
		completedAt: string | null;
		error: string | null;
	};

	type LanguageOption = { code: string; label: string };
	type CredentialSlot = { source: 'environment' | 'database' | 'missing'; configured: boolean };

	interface Props {
		tmdbConfigured: boolean;
		tmdbAccessToken: CredentialSlot;
		tmdbApiKey: CredentialSlot;
		tmdbLanguage: string;
		tmdbLanguageSource: 'saved' | 'env' | 'default';
		tmdbLanguages: LanguageOption[];
		radarr: ArrSnapshot;
		sonarr: ArrSnapshot;
		loadError: string | null;
		jobs: JobRow[];
	}

	let {
		tmdbConfigured,
		tmdbAccessToken,
		tmdbApiKey,
		tmdbLanguage,
		tmdbLanguageSource,
		tmdbLanguages,
		radarr,
		sonarr,
		loadError,
		jobs,
	}: Props = $props();
</script>

{#if loadError}
	<p class="mb-8 text-sm text-orbit-danger" role="alert">{loadError}</p>
{/if}

<section class="ui-panel mb-6 space-y-3">
	<h2 class="text-xl font-semibold tracking-tight">Metadata</h2>
	<p class="text-sm text-orbit-muted">
		TMDb is configured with a server-side credential. It never appears in the browser.
	</p>
	<p class={['text-sm', tmdbConfigured ? 'text-orbit-ok' : 'text-orbit-warn']}>
		{tmdbConfigured ? 'TMDB credentials are available.' : 'Add a TMDB token or API key to search and sync.'}
	</p>
	<TmdbCredentialsForm accessToken={tmdbAccessToken} apiKey={tmdbApiKey} />
	<TmdbLanguageForm language={tmdbLanguage} source={tmdbLanguageSource} options={tmdbLanguages} />
</section>

<ArrInstanceForm type="radarr" title="Radarr" initial={radarr} />
<ArrInstanceForm type="sonarr" title="Sonarr" initial={sonarr} />

<section id="sync" class="ui-panel mt-6 space-y-4">
	<h2 class="text-xl font-semibold tracking-tight">Sync</h2>
	<p class="text-sm text-orbit-muted">
		Failed rows below explain why a run stopped. Orbitarr does not retry validation errors.
	</p>
	<SyncNow jobs={jobs} />
</section>
