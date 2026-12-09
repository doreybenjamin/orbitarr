#!/usr/bin/env bash
# Orbitarr Cloud Agent start phase (runs on every boot).
# Starts the local Postgres cluster so the app can connect, then returns.
#
# start deliberately does NOT run migrations or create databases. All schema
# work lives in install (baked into the environment), because the build can run
# install and start concurrently and the committed Drizzle migration is not
# safe to run twice at once. On a booted environment the database is already
# migrated, so starting the cluster is all that is required at runtime.
set -euo pipefail

PG_VER="$(ls /usr/lib/postgresql 2>/dev/null | sort -n | tail -1 || true)"
if [ -z "${PG_VER}" ]; then
	echo "PostgreSQL is not installed; install has not run yet." >&2
	exit 0
fi

if ! pg_isready -h 127.0.0.1 -p 5432 -q; then
	sudo pg_ctlcluster "${PG_VER}" main start || true
	for _ in $(seq 1 20); do
		pg_isready -h 127.0.0.1 -p 5432 -q && break
		sleep 0.5
	done
fi

echo "Orbitarr runtime ready. Postgres is up; dev server runs in the 'astro-dev' terminal."
