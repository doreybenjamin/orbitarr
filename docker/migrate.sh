#!/bin/sh
# Applies db/migrations/*.sql once each, in filename order, each in its own transaction.
# Connects to DATABASE_URL when set, else through the PG* variables.
set -eu

if [ -n "${DATABASE_URL:-}" ]; then set -- -d "$DATABASE_URL"; else set --; fi

# One psql session for the whole run: it holds the advisory lock, so two containers starting
# together apply the migrations one after the other. The lock is released when the session ends.
{
  cat <<'SQL'
DO $$ BEGIN PERFORM pg_advisory_lock(hashtext('orbitarr_migrations')); END $$;
SET client_min_messages = warning;
CREATE TABLE IF NOT EXISTS public.orbitarr_applied_migrations (
  filename text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
RESET client_min_messages;
SQL
  for file in "${MIGRATIONS_DIR:-/migrations}"/*.sql; do
    name=$(basename "$file")
    printf '%s\n' \
      "SELECT EXISTS (SELECT 1 FROM public.orbitarr_applied_migrations WHERE filename = '$name') AS applied \\gset" \
      '\if :applied' \
      '\else' \
      "\\echo Applying $name" \
      'BEGIN;' \
      "\\i '$file'" \
      "INSERT INTO public.orbitarr_applied_migrations (filename) VALUES ('$name');" \
      'COMMIT;' \
      '\endif'
  done
} | psql "$@" -v ON_ERROR_STOP=1 -q
echo "Migrations up to date."
