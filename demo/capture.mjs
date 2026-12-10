// Captures the running demo with an installed Chrome or Edge (headless), through the DevTools protocol.
//   node --env-file=demo/demo.env demo/capture.mjs [--check]
// --check writes review shots of full pages to demo/.cache instead of docs/screenshots.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = `http://localhost:${process.env.PORT}`;
const check = process.argv.includes('--check');
const OUT = check ? 'demo/.cache' : 'docs/screenshots';
const PAGES = [
	['home', '/'],
	['talent-detail', '/talent/137427'],
	['title-detail', '/movies/1170608'],
	['library', '/library?arr=in-arr'],
	['activity', '/activity'],
	['settings', '/settings'],
];
const browser = [
	process.env.BROWSER_PATH,
	'C:/Program Files/Google/Chrome/Application/chrome.exe',
	'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
	'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
	'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
	'/usr/bin/chromium',
	'/usr/bin/google-chrome',
].find((path) => path && existsSync(path));
if (!browser) throw new Error('No Chrome or Edge found. Set BROWSER_PATH.');

const profile = await mkdtemp(join(tmpdir(), 'orbitarr-capture-'));
const child = spawn(browser, [
	'--headless=new',
	// Port 0: the browser picks a free one, so another debugging session is never reused.
	'--remote-debugging-port=0',
	`--user-data-dir=${profile}`,
	'--hide-scrollbars',
	'--no-first-run',
	'about:blank',
]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let target;
for (let i = 0; i < 50 && !target; i += 1) {
	await sleep(200);
	try {
		const [port] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).trim().split(String.fromCharCode(10));
		const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
		target = list.find((item) => item.type === 'page');
	} catch {
		// Browser still starting.
	}
}
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
let nextId = 0;
const pending = new Map();
const consoleErrors = [];
socket.addEventListener('message', ({ data }) => {
	const message = JSON.parse(data);
	if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
		consoleErrors.push(`${message.params.entry.text} ${message.params.entry.url ?? ''}`.slice(0, 200));
	}
	pending.get(message.id)?.(message.result);
});
const send = (method, params = {}) =>
	new Promise((resolve) => {
		const id = ++nextId;
		pending.set(id, resolve);
		socket.send(JSON.stringify({ id, method, params }));
	});
const evaluate = async (expression) =>
	(await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
const goto = async (path) => {
	await send('Page.navigate', { url: BASE + path });
	await sleep(1500);
	// Wait until the images inside the viewport have loaded.
	for (let i = 0; i < 40; i += 1) {
		const ready = await evaluate(`document.readyState === 'complete' && [...document.images]
			.filter((img) => img.getBoundingClientRect().top < innerHeight && img.getBoundingClientRect().bottom > 0)
			.every((img) => img.complete)`);
		if (ready) break;
		await sleep(500);
	}
	await sleep(1200);
};

await send('Page.enable');
await send('Log.enable');
const setViewport = (width, height) =>
	send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
await setViewport(1440, 1340);
await goto('/login');
const status = await evaluate(`fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' },
	body: JSON.stringify({ username: 'admin', password: ${JSON.stringify(process.env.ORBITARR_AUTH_PASSWORD)} }) }).then((r) => r.status)`);
if (status !== 200) throw new Error(`Login failed: ${status}`);

await mkdir(OUT, { recursive: true });
const views = check ? [[1440, 1340, ''], [390, 844, '-mobile']] : [[1440, 1340, '']];
for (const [width, height, suffix] of views) {
	await setViewport(width, height);
	for (const [name, path] of PAGES) {
		await goto(path);
		const info = await evaluate(`({ path: location.pathname, h1: document.querySelector('h1')?.textContent.trim(),
			broken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.currentSrc).map((i) => i.currentSrc).slice(0, 3),
			overflow: document.documentElement.scrollWidth - innerWidth, height: document.documentElement.scrollHeight })`);
		console.log(name + suffix, JSON.stringify(info));
		if (check) await setViewport(width, Math.min(info.height, 3000));
		await sleep(check ? 1500 : 0);
		const shot = await send('Page.captureScreenshot', { format: 'png' });
		await writeFile(`${OUT}/${name}${suffix}.png`, Buffer.from(shot.data, 'base64'));
		if (check) await setViewport(width, height);
	}
}
console.log('console errors:', consoleErrors.slice(0, 8));
await send('Browser.close');
socket.close();
child.kill();
process.exit(0);
