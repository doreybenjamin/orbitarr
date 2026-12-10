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
	integrations: [
		svelte(),
	],
	adapter: node({ mode: 'standalone' }),
	vite: {
		plugins: [tailwindcss()],
	},
});
