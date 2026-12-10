<script lang="ts">
	import { onMount } from 'svelte';

	const MAX_RELOADS = 10;
	const INTERVAL_MS = 3000;

	onMount(() => {
		const key = `orbitarr-filmography-pending:${window.location.pathname}`;
		const count = Number(sessionStorage.getItem(key) ?? '0');
		if (count >= MAX_RELOADS) {
			return;
		}

		const timer = window.setTimeout(() => {
			sessionStorage.setItem(key, String(count + 1));
			window.location.reload();
		}, INTERVAL_MS);

		return () => window.clearTimeout(timer);
	});
</script>

<p class="text-sm text-orbitarr-muted" aria-live="polite">
	Loading the filmography…
</p>
