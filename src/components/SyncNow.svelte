<script lang="ts">
	type JobRow = {
		id: string;
		jobType: string;
		status: string;
		completedAt: string | null;
		error: string | null;
	};

	interface Props {
		jobs: JobRow[];
		compact?: boolean;
	}

	let { jobs, compact = false }: Props = $props();
	let pending = $state(false);
	let status = $state('');
	let error = $state('');

	async function syncNow() {
		pending = true;
		error = '';
		status = '';
		try {
			const response = await fetch('/api/sync/now', { method: 'POST' });
			const body = (await response.json().catch(() => null)) as {
				ok?: boolean;
				processed?: number;
				succeeded?: number;
				failed?: number;
				error?: string;
			} | null;
			if (!response.ok || !body?.ok) {
				error = body?.error ?? 'Could not sync';
				return;
			}
			status = `${body.processed ?? 0} job(s) started (${body.succeeded ?? 0} ok, ${body.failed ?? 0} failed). Refresh for details.`;
		} catch {
			error = 'Network error';
		} finally {
			pending = false;
		}
	}
</script>

<div class="space-y-4">
	{#if !compact}
		<p class="text-sm text-orbitarr-muted">
			A background worker syncs on a schedule. Jobs are small and idempotent. Sync now uses the same runner. If automation is on, missing titles can be added to Radarr / Sonarr.
		</p>
	{/if}
	<button class="ui-btn" type="button" disabled={pending} onclick={syncNow}>
		{pending ? 'Syncing…' : 'Sync'}
	</button>
	{#if status}
		<p class="text-sm text-orbitarr-ok">{status}</p>
	{/if}
	{#if error}
		<p class="text-sm text-orbitarr-danger" role="alert">{error}</p>
	{/if}
	{#if jobs.length > 0 && !compact}
		<ul class="space-y-1 text-sm text-orbitarr-muted">
			{#each jobs as job (job.id)}
				<li>
					{job.jobType} · {job.status}
					{#if job.error}
						· {job.error}
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>
