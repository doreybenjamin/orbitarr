#!/bin/sh
# Applies db/migrations/*.sql once each, in filename order.
set -eu

PSQL="psql -v ON_ERROR_STOP=1 -q"

$PSQL <<'SQL'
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
