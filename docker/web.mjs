// Web server with a graceful stop: finish the requests in flight, then exit.
process.env.ASTRO_NODE_AUTOSTART = 'disabled';
const { startServer } = await import('../dist/server/entry.mjs');
const { server, done } = startServer();
const http = server.server;

const stop = () => {
	http.close();
	// Kept-alive connections would otherwise hold the server open once their request is done.
	setInterval(() => http.closeIdleConnections(), 200);
	setTimeout(() => http.closeAllConnections(), 10_000);
};
process.once('SIGTERM', stop);
process.once('SIGINT', stop);

await done;
process.exit(0);
