// @ts-check
import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import node from '@astrojs/node';
import tailwindcss from '@tailwindcss/vite';
import { loadEnvFile } from 'node:process';

for (const file of ['.env.local', '.env']) {
	try {
		loadEnvFile(file);
	} catch {
		// Optional: file may be absent.
	}
}

export default defineConfig({
	output: 'server',
	session: false,
	security: {
		// Believe the Host and X-Forwarded-Proto of the request, whatever the domain: a self-hosted
		// app is reached by an unknown name, often through an HTTPS reverse proxy. Without this,
		// "Sync now" and "Log out" are refused as cross-site there. Browsers set both headers
		// themselves, so another site still cannot pass the origin check.
		allowedDomains: [{ protocol: 'http' }, { protocol: 'https' }],
	},
	integrations: [
		svelte(),
	],
	adapter: node({ mode: 'standalone' }),
	vite: {
		plugins: [tailwindcss()],
	},
});
