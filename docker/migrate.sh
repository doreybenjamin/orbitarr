#!/bin/sh
# Applies supabase/migrations/*.sql once each, in filename order.
# Plain Postgres has no Supabase roles, so create the ones the migrations reference.
set -eu

PSQL="psql -v ON_ERROR_STOP=1 -q"

$PSQL <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.orbitarr_applied_migrations (
  filename text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
SQL

for file in "${MIGRATIONS_DIR:-/migrations}"/*.sql; do
  name=$(basename "$file")
  done=$($PSQL -tA -c "SELECT 1 FROM public.orbitarr_applied_migrations WHERE filename = '$name'")
  if [ -n "$done" ]; then continue; fi
  echo "Applying $name"
  { echo "BEGIN;"; cat "$file"; echo; echo "INSERT INTO public.orbitarr_applied_migrations (filename) VALUES ('$name');"; echo "COMMIT;"; } | $PSQL
done
echo "Migrations up to date."
