#!/usr/bin/env bash
# Orbitarr Cloud Agent start phase (every boot): start PostgreSQL. Schema work belongs to install.
set -euo pipefail

if ! ls /usr/lib/postgresql >/dev/null 2>&1; then
	echo "PostgreSQL is not installed; install has not run yet." >&2
	exit 0
fi

bash "$(dirname "$0")/db-up.sh"
