// @ts-check
import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import node from '@astrojs/node';
import tailwindcss from '@tailwindcss/vite';
import sentry from '@sentry/astro';
import { loadEnvFile } from 'node:process';

for (const file of ['.env.local', '.env']) {
	try {
		loadEnvFile(file);
	} catch {
		// Optional: file may be absent.
	}
}

const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;
const uploadSentrySourceMaps =
	process.env.SENTRY_UPLOAD_SOURCEMAPS === 'true' && Boolean(sentryAuthToken);

export default defineConfig({
	output: 'server',
	session: false,
	integrations: [
		sentry({
			org: 'dorey-benjamin',
			project: 'orbit',
			authToken: sentryAuthToken,
			sourceMapsUploadOptions: {
				enabled: uploadSentrySourceMaps,
			},
		}),
		svelte(),
	],
	adapter: node({ mode: 'standalone' }),
	vite: {
		plugins: [tailwindcss()],
	},
});
