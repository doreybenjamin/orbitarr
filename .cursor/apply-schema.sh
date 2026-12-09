#!/usr/bin/env bash
# Apply Orbitarr's canonical SQL migrations with psql.
#
# The committed migrations under supabase/migrations/ are the source of truth
# (see README "Setup"): they define the full schema that src/lib/db/schema.ts
# and the app queries expect (genres, hidden_media, tmdb_lists, extra indexes).
# The single drizzle/0000_*.sql snapshot only covers Phase 1 and is stale, so it
# must NOT be used to provision the dev database.
#
# We apply the .sql files directly with psql rather than `drizzle-kit migrate`:
# in the prebuilt environment pod drizzle-kit fails opaquely (its spinner hides
# the error) and rolls the whole transaction back, leaving an empty database.
# psql with ON_ERROR_STOP surfaces any error, and a small bookkeeping table makes
# re-runs skip already-applied files.
#
# install owns ALL schema work and recreates an empty database immediately before
# calling this script, so the Phase 1 migration (CREATE TYPE / CREATE TABLE
# without IF NOT EXISTS) always applies against a clean database exactly once.
set -euo pipefail

cd "$(dirname "$0")/.."

DB_NAME="${ORBITARR_DB_NAME:-orbit}"
DB_USER="${ORBITARR_DB_USER:-orbit}"
DB_PASSWORD="${ORBITARR_DB_PASSWORD:-orbit_local_dev}"

PSQL=(env PGPASSWORD="${DB_PASSWORD}" psql -h 127.0.0.1 -p 5432 -U "${DB_USER}" -d "${DB_NAME}" -v ON_ERROR_STOP=1)

# Bookkeeping table so a re-run without a fresh database skips applied files.
"${PSQL[@]}" -q <<'SQL'
CREATE TABLE IF NOT EXISTS "_orbit_migrations" (
	"filename" text PRIMARY KEY,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL
);
SQL

# Apply every canonical migration in lexical (chronological) filename order.
shopt -s nullglob
for path in $(ls supabase/migrations/*.sql | sort); do
	name="$(basename "${path}")"
	applied="$("${PSQL[@]}" -tAc "SELECT 1 FROM \"_orbit_migrations\" WHERE filename = '${name}' LIMIT 1")"
	if [ "${applied}" = "1" ]; then
		echo "Migration ${name} already applied; skipping."
		continue
	fi
	echo "Applying migration ${name}..."
	"${PSQL[@]}" -q -f "${path}"
	"${PSQL[@]}" -q -c "INSERT INTO \"_orbit_migrations\" (filename) VALUES ('${name}');"
done

echo "Schema up to date."
