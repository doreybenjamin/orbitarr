#!/bin/sh
# Starts the image the ways people will and checks that it holds. Usage: sh .github/smoke.sh <image>
set -eu
export MSYS_NO_PATHCONV=1 # Git Bash would otherwise rewrite /data.

image=${1:?usage: sh .github/smoke.sh <image>}
id=orbitarr-smoke-$$
app=$id-app
db=$id-db

cleanup() {
	docker rm -fv "$app" "$db" >/dev/null 2>&1 || true
	docker volume rm "$id-data" "$id-old" "$id-env" "$id-ext" >/dev/null 2>&1 || true
	docker network rm "$id" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

fail() {
	echo "FAIL: $*" >&2
	docker logs "$app" 2>&1 | tail -40 >&2 || true
	exit 1
}

state() { docker inspect -f "$1" "$app"; }

healthy() {
	i=0
	while [ "$i" -lt 90 ]; do
		[ "$(state '{{.State.Health.Status}}')" = healthy ] && return 0
		[ "$(state '{{.State.Status}}')" = running ] || fail "$1: the container stopped"
		i=$((i + 1))
		sleep 2
	done
	fail "$1: not healthy after 180 s"
}

sql() { docker exec "$app" psql -h 127.0.0.1 -U orbitarr -d orbitarr -v ON_ERROR_STOP=1 -tAc "$1"; }
marker() { [ "$(sql 'SELECT id FROM smoke_marker')" = 42 ] || fail "$1: data lost"; }

echo "fresh installation"
docker run -d --name "$app" -v "$id-data:/data" "$image" >/dev/null
healthy fresh
sql 'CREATE TABLE smoke_marker (id int); INSERT INTO smoke_marker VALUES (42)' >/dev/null

echo "second container on the same volume"
docker run -d --name "$db" -v "$id-data:/data" "$image" >/dev/null
code=$(timeout 90 docker wait "$db") || fail "second container: still running"
[ "$code" != 0 ] || fail "second container: exit code 0"
docker logs "$db" 2>&1 | grep -q 'Another container' || fail "second container: no explanation"
docker rm "$db" >/dev/null
marker "second container"

echo "clean restart"
docker stop -t 30 "$app" >/dev/null
[ "$(state '{{.State.ExitCode}}')" = 0 ] || fail "stop: exit code $(state '{{.State.ExitCode}}')"
order=$(docker logs "$app" 2>&1 | grep -oE 'Worker stopped|database system is shut down' | tr '\n' ' ')
[ "$order" = "Worker stopped database system is shut down " ] || fail "stop: PostgreSQL must stop after the worker, got: $order"
docker start "$app" >/dev/null
healthy restart
marker restart

echo "killed"
docker kill "$app" >/dev/null
docker start "$app" >/dev/null
healthy killed
marker killed
docker rm -f "$app" >/dev/null

echo "installation whose database is elsewhere"
docker run --rm -v "$id-old:/data" --entrypoint sh "$image" -c 'echo secret > /data/auth.secret'
docker run -d --name "$app" -v "$id-old:/data" "$image" >/dev/null
code=$(timeout 90 docker wait "$app") || fail "old installation: still running"
[ "$code" != 0 ] || fail "old installation: exit code 0"
docker logs "$app" 2>&1 | grep -q 'already has data' || fail "old installation: no explanation"
docker rm "$app" >/dev/null

echo "old installation with its secrets in the environment"
docker run -d --name "$app" -v "$id-env:/data" -e ORBITARR_AUTH_SECRET=fixed "$image" >/dev/null
code=$(timeout 90 docker wait "$app") || fail "secrets in environment: started empty"
[ "$code" != 0 ] || fail "secrets in environment: exit code 0"
docker logs "$app" 2>&1 | grep -q 'already has data' || fail "secrets in environment: no explanation"
docker rm "$app" >/dev/null

echo "moving to the embedded database"
docker run -d --name "$app" -v "$id-old:/data" -e ORBITARR_NEW_DATABASE=true "$image" >/dev/null
healthy adopt
docker rm -f "$app" >/dev/null

echo "external database"
docker network create "$id" >/dev/null
docker run -d --name "$db" --network "$id" --network-alias db -e POSTGRES_USER=orbitarr \
	-e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine >/dev/null
docker run -d --name "$app" --network "$id" -v "$id-ext:/data" \
	-e DATABASE_URL=postgres://orbitarr@db:5432/orbitarr "$image" >/dev/null
healthy external
docker exec "$app" test ! -e /data/postgres || fail "external: an embedded database was created"

echo "OK"
