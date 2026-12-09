#!/usr/bin/env bash
# Bring up the local Postgres used for Orbitarr development.
# Idempotent: starts the default Debian/Ubuntu cluster and ensures the orbit
# role + database exist. Callers serialize DB work via .cursor/db-lock.sh, so
# this script performs no locking itself.
set -euo pipefail

DB_NAME="${ORBITARR_DB_NAME:-orbit}"
DB_USER="${ORBITARR_DB_USER:-orbit}"
DB_PASSWORD="${ORBITARR_DB_PASSWORD:-orbit_local_dev}"

# Detect the installed PostgreSQL major version (newest if several).
PG_VER="$(ls /usr/lib/postgresql 2>/dev/null | sort -n | tail -1 || true)"
if [ -z "${PG_VER}" ]; then
	echo "PostgreSQL is not installed; run .cursor/install.sh first." >&2
	exit 1
fi

# Start the default cluster if it is not already accepting connections.
if ! pg_isready -h 127.0.0.1 -p 5432 -q; then
	sudo pg_ctlcluster "${PG_VER}" main start || true
	for _ in $(seq 1 20); do
		pg_isready -h 127.0.0.1 -p 5432 -q && break
		sleep 0.5
	done
fi

# Ensure the application role exists.
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='${DB_USER}'" | grep -q 1; then
	sudo -u postgres psql -c "CREATE ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASSWORD}';"
fi

# Ensure Supabase's standard roles exist. The canonical migrations under
# supabase/migrations/ REVOKE/GRANT on anon, authenticated, and service_role
# (roles Supabase pre-creates but a plain local cluster does not). Creating
# them here lets those production migrations apply unchanged for local dev.
sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<'SQL'  # pragma: allowlist secret
DO $$
DECLARE r text;
BEGIN
	FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
		IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
			EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT', r);
		END IF;
	END LOOP;
END
$$;
SQL

# Ensure the application database exists and is owned by the role.
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1; then
	sudo -u postgres psql -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};"
fi

# Verify the application role can connect before the caller runs migrations.
if ! PGPASSWORD="${DB_PASSWORD}" psql -h 127.0.0.1 -p 5432 -U "${DB_USER}" -d "${DB_NAME}" -tAc "SELECT 1" >/dev/null; then
	echo "ERROR: could not connect to ${DB_USER}@127.0.0.1:5432/${DB_NAME}" >&2
	exit 1
fi

echo "Postgres is up: ${DB_USER}@127.0.0.1:5432/${DB_NAME}"
