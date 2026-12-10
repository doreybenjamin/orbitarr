// Starts the Radarr/Sonarr mock, then the built Orbitarr server.
import { startMockArr } from './mock-arr.mjs';

await startMockArr();
await import(new URL('../dist/server/entry.mjs', import.meta.url).href);
console.log(`Demo: http://localhost:${process.env.PORT} (password in demo/demo.env)`);
