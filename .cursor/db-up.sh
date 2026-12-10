#!/usr/bin/env bash
# Starts the system PostgreSQL and makes sure the orbitarr role and database exist. Idempotent.
set -euo pipefail

PG_VER="$(ls /usr/lib/postgresql 2>/dev/null | sort -n | tail -1 || true)"
if [ -z "${PG_VER}" ]; then
	echo "PostgreSQL is not installed; run .cursor/install.sh first." >&2
	exit 1
fi

if ! pg_isready -h 127.0.0.1 -p 5432 -q; then
	sudo pg_ctlcluster "${PG_VER}" main start || true
	for _ in $(seq 1 20); do
		pg_isready -h 127.0.0.1 -p 5432 -q && break
		sleep 0.5
	done
fi

if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='orbitarr'" | grep -q 1; then
	sudo -u postgres psql -c "CREATE ROLE orbitarr WITH LOGIN PASSWORD 'orbitarr_local_dev';"  # pragma: allowlist secret
fi
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='orbitarr'" | grep -q 1; then
	sudo -u postgres psql -c "CREATE DATABASE orbitarr OWNER orbitarr;"
fi

echo "PostgreSQL is up on 127.0.0.1:5432."
