#!/usr/bin/env bash
# Orbitarr Cloud Agent install phase: PostgreSQL, dependencies, .env, schema.
#
# The cloud agent runs the app with `pnpm dev` against a system PostgreSQL. Everything else is
# the same as the Docker deployment: the SQL files in db/migrations/ applied by docker/migrate.sh.
# Idempotent, and the only phase that touches the schema (install and start can run concurrently).
set -euo pipefail

cd "$(dirname "$0")/.."
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0

# 1. Database server and client, installed only when missing. apt is retried because the
#    package mirror can fail transiently.
if ! command -v pg_ctlcluster >/dev/null 2>&1; then
	for attempt in 1 2 3 4; do
		sudo dpkg --configure -a 2>/dev/null || true
		if sudo apt-get update -y \
			&& sudo DEBIAN_FRONTEND=noninteractive apt-get install -y --fix-missing postgresql; then  # pragma: allowlist secret
			break
		fi
		if [ "${attempt}" = 4 ]; then
			echo "ERROR: database server installation failed." >&2
			exit 1
		fi
		sleep "$((attempt * 5))"
	done
fi

# 2. Dependencies, with the pnpm version pinned in package.json (as in the Dockerfile).
corepack pnpm install --frozen-lockfile

# 3. Local environment file, from the same example as local development. Never overwritten.
if [ ! -f .env ]; then
	sed 's#^DATABASE_URL=.*#DATABASE_URL=postgres://orbitarr:orbitarr_local_dev@127.0.0.1:5432/orbitarr#' .env.example > .env
fi

# 4. Database and schema.
bash .cursor/db-up.sh
# A prebuilt environment made by an earlier version of this script tracked migrations in another
# table: its database (re-syncable cache only) cannot be migrated forward, so start it again.
if sudo -u postgres psql -d orbitarr -tAc "SELECT to_regclass('_orbitarr_migrations')" | grep -q .; then
	sudo -u postgres psql -v ON_ERROR_STOP=1 -c "DROP DATABASE orbitarr WITH (FORCE);" -c "CREATE DATABASE orbitarr OWNER orbitarr;"
fi
PGHOST=127.0.0.1 PGPORT=5432 PGUSER=orbitarr PGPASSWORD=orbitarr_local_dev PGDATABASE=orbitarr \
	MIGRATIONS_DIR=db/migrations sh docker/migrate.sh

echo "Orbitarr install complete."
