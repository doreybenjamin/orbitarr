<script lang="ts">
	import { untrack } from 'svelte';
	import { presenceLabel } from '../lib/format';
	import type { ArrKind, ArrSnapshot } from '../lib/arr/public';
	type Profile = { id: string; name: string };
	type Tag = { id: string; label: string };

	interface Props {
		type: 'movie' | 'series';
		tmdbId: number;
		inLibrary: boolean;
		presence: 'Present' | 'Prepared' | 'Missing' | 'Upcoming';
		qualityName: string | null;
		currentProfileId: string;
		currentTagIds: string[];
		profiles: Profile[];
		tags: Tag[];
	}

	let {
		type,
		tmdbId,
		inLibrary,
		presence,
		qualityName,
		currentProfileId,
		currentTagIds,
		profiles,
		tags,
	}: Props = $props();

	let qualityProfileId = $state(untrack(() => currentProfileId || profiles[0]?.id || ''));
	let selectedTagIds = $state.raw(untrack(() => currentTagIds));
	let uiProfiles = $state.raw(untrack(() => toUiProfiles(profiles)));
	let uiTags = $state.raw(untrack(() => toUiTags(tags)));
	let pending = $state(false);
	let status = $state('');
	let error = $state('');
	let added = $state(untrack(() => inLibrary));
	let currentPresence = $state(untrack(() => presence));
	let catalogPending = $state(false);

	function toUiProfiles(rows: Profile[]): Profile[] {
		return rows.filter((profile) => profile.id);
	}

	function toUiTags(rows: Tag[]): Tag[] {
		return rows.filter((tag) => tag.id);
	}

	function arrKindForType(mediaType: 'movie' | 'series'): ArrKind {
		return mediaType === 'movie' ? 'radarr' : 'sonarr';
	}

	async function refreshCatalogFromApi() {
		if (catalogPending || uiProfiles.length > 0) {
			return;
		}
		catalogPending = true;
		try {
			const response = await fetch(`/api/arr/${arrKindForType(type)}`);
			if (!response.ok) {
				return;
			}
			const body = (await response.json()) as ArrSnapshot;
			const nextProfiles = toUiProfiles(
				body.qualityProfiles.map((profile) => ({
					id: profile.id ?? '',
					name: profile.name,
				})),
			);
			const nextTags = toUiTags(
				body.tags.map((tag) => ({
					id: tag.id ?? '',
					label: tag.label,
				})),
			);
			if (nextProfiles.length === 0) {
				return;
			}
			uiProfiles = nextProfiles;
			uiTags = nextTags;
			if (!qualityProfileId) {
				qualityProfileId = currentProfileId || nextProfiles[0]?.id || '';
			}
		} catch {
			// SSR or a later interaction can still recover.
		} finally {
			catalogPending = false;
		}
	}

	$effect(() => {
		added = inLibrary;
		currentPresence = presence;
	});

	$effect(() => {
		if (currentProfileId) {
			qualityProfileId = currentProfileId;
		} else if (!qualityProfileId && uiProfiles[0]?.id) {
			qualityProfileId = uiProfiles[0].id;
		}
	});

	$effect(() => {
		selectedTagIds = currentTagIds;
	});

	$effect(() => {
		uiProfiles = toUiProfiles(profiles);
		uiTags = toUiTags(tags);
	});

	$effect(() => {
		if (added || uiProfiles.length > 0) {
			return;
		}
		void refreshCatalogFromApi();
	});

	const target = $derived(type === 'movie' ? 'Radarr' : 'Sonarr');
	const activeTags = $derived(uiTags.filter((tag) => selectedTagIds.includes(tag.id)));

	function toggleTag(id: string) {
		selectedTagIds = selectedTagIds.includes(id)
			? selectedTagIds.filter((tagId) => tagId !== id)
			: [...selectedTagIds, id];
	}

	async function readBody(response: Response) {
		return (await response.json().catch(() => null)) as {
			ok?: boolean;
			result?: string;
			error?: string;
		} | null;
	}

	async function addNow() {
		if (!qualityProfileId) {
			error = 'Choose a quality profile first.';
			return;
		}
		pending = true;
		error = '';
		status = '';
		try {
			const response = await fetch('/api/media/add', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ type, tmdbId, qualityProfileId, tagIds: selectedTagIds }),
			});
			const body = await readBody(response);
			if (!response.ok || !body?.ok) {
				error = body?.error ?? 'Could not add';
				return;
			}
			if (body.result === 'exists' || body.result === 'added') {
				added = true;
				currentPresence = 'Prepared';
				status =
					body.result === 'exists'
						? `Already in ${target}. Local cache updated.`
						: `Added to ${target}.`;
				return;
			}
			status = 'Nothing to add.';
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}

</script>

{#if !added || status || error}
	<div class="space-y-5">
		{#if !added}
			<div class="media-status-bar">
				<span class="media-status-badge is-arr">
					{target} : {presenceLabel(currentPresence)}{qualityName ? ` · ${qualityName}` : ''}
				</span>
				{#if activeTags.length > 0}
					<span class="media-status-badge is-tag">
						Tags : {activeTags.map((tag) => tag.label).join(', ')}
					</span>
				{/if}
			</div>
			{#if uiProfiles.length === 0}
				<p class="text-sm text-orbitarr-warn">
					{catalogPending
						? `Loading ${target} profiles…`
						: `Save and test ${target} in Settings to load quality profiles.`}
				</p>
			{:else}
				<div class="flex flex-wrap items-end gap-3">
					<label class="block space-y-2 text-sm">
						<span class="text-orbitarr-muted">Quality profile</span>
						<select class="ui-select" bind:value={qualityProfileId}>
							{#each uiProfiles as profile (profile.id)}
								<option value={profile.id}>{profile.name}</option>
							{/each}
						</select>
					</label>
					<button class="ui-btn" type="button" disabled={pending} onclick={addNow}>
						{pending ? 'Adding…' : `Add to ${target}`}
					</button>
				</div>
				{#if uiTags.length > 0}
					<div>
						<p class="mb-2 text-sm text-orbitarr-muted">Tags</p>
						<div class="flex flex-wrap gap-3">
							{#each uiTags as tag (tag.id)}
								<label class="flex items-center gap-2 text-sm">
									<input
										type="checkbox"
										checked={selectedTagIds.includes(tag.id)}
										onchange={() => toggleTag(tag.id)}
									/>
									{tag.label}
								</label>
							{/each}
						</div>
					</div>
				{/if}
			{/if}
		{/if}
		{#if status}
			<p class="text-sm text-orbitarr-ok">{status}</p>
		{/if}
		{#if error}
			<p class="text-sm text-orbitarr-danger" role="alert">{error}</p>
		{/if}
	</div>
{/if}
