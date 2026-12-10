# Single Container Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Orbitarr runs from one image and one container, with PostgreSQL inside it.

**Architecture:** When `DATABASE_URL` is not set, `src/runtime/start.ts` initialises and starts a PostgreSQL 17 server in `/data/postgres`, listening on the container's loopback only, then runs the web server and the worker as today. When `DATABASE_URL` is set, nothing changes: installations with a separate database (including those that pull `latest` with their current Compose file) keep working.

**Tech Stack:** Node 22, `node:22-alpine3.25`, Alpine packages `postgresql17`, `postgresql17-client`, `tini`, Docker.

**Spec:** none. The decision was taken in conversation on 2026-12-10: embed PostgreSQL rather than move to SQLite.

**Checked beforehand:** in `node:22-alpine` (Alpine 3.25.0), `postgresql17` installs, and the `node` user can run `initdb`, start the server on 127.0.0.1 without a Unix socket, `createdb` and query (PostgreSQL 17.12). The server files take about 16 MB, libraries not counted. Restarting after a kill was **not** checked: Task 3 does.

## Global Constraints

- PostgreSQL major version is 17. A change of major version is out of scope.
- Embedded URL, exact: `postgres://orbitarr@127.0.0.1:5432/orbitarr`. No Unix socket, no published database port.
- Data directory: `/data/postgres` (`ORBITARR_DATA_DIR` + `/postgres`).
- No new npm dependency. No schema change, no new migration.
- Release stays `0.1.0`.
- Do not touch `src/lib/server/auth.ts`, `docker-compose.dev.yml` or the demo.
- Nothing is pushed and the tag is not moved without the owner's explicit yes (Task 5).

## Review Focus

- An existing installation switches to the new Compose file: it must refuse to start, not come up empty with an open setup page (Task 1).
- The container is killed (power cut, `docker kill`): the next start must recover on its own (Task 3).
- `docker stop` while the worker runs a job: web and worker stop first, PostgreSQL last (Task 2).
- A backup that copies `/data` while PostgreSQL runs is unusable: documented commands must exclude `./postgres` (Task 4).
- `/data` bound to a folder the `node` user cannot own (Windows or network share, `user:` override): fail with the PostgreSQL error in the logs, never loop on "waiting for PostgreSQL" (Task 2).

## File Structure

| File | Role |
| --- | --- |
| `src/runtime/embedded-postgres.ts` (new) | Decides whether to initialise, starts and stops the server |
| `src/runtime/embedded-postgres.test.ts` (new) | Tests of those decisions |
| `src/runtime/start.ts`, `src/runtime/healthcheck.ts` | Use the module |
| `Dockerfile` | Adds the server and `tini` |
| `.github/smoke.sh` (new), `.github/workflows/docker.yml` | Proves the image before it is published |
| `docker-compose.yml`, `src/runtime/deployment.test.ts` | One service |
| `README.md`, `docs/docker.md`, `AGENTS.md` | New layout and the move from the old one |

---

### Task 1: Deciding what to do with `/data`

**Files:**
- Create: `src/runtime/embedded-postgres.ts`, `src/runtime/embedded-postgres.test.ts`
- Modify: `package.json` (add the test file to the `test` script)

**Interfaces:**
- Produces: `EMBEDDED_DATABASE_URL: string`, `POSTGRES_MAJOR = '17'`, `planDataDir(dataDir: string, adopt: boolean): 'init' | 'reuse'` (throws `Error`).

Rules, in this order:

1. `<dataDir>/postgres/PG_VERSION` contains `17`: `'reuse'`.
2. It contains anything else: throw, naming both versions.
3. `<dataDir>/encryption.key` or `<dataDir>/auth.secret` exists and `adopt` is false: throw
   `This installation already has data but no embedded database. To keep an external database, set DATABASE_URL. To move to the embedded one, follow docs/docker.md, "From the two-container layout".`
4. Otherwise: `'init'`.

- [ ] **Step 1: Write the failing tests**, each on a fresh `mkdtempSync` directory:

```ts
it('initialises an empty data directory', () => assert.equal(planDataDir(dir, false), 'init'));
it('reuses a cluster of the same major version', () => {
	cluster(dir, '17\n'); // mkdir postgres, write PG_VERSION
	assert.equal(planDataDir(dir, false), 'reuse');
});
it('refuses a cluster of another major version', () => {
	cluster(dir, '16\n');
	assert.throws(() => planDataDir(dir, false), /16.*17/);
});
for (const file of ['encryption.key', 'auth.secret']) {
	it(`refuses an installation whose database is elsewhere (${file})`, () => {
		writeFileSync(join(dir, file), 'x');
		assert.throws(() => planDataDir(dir, false), /already has data/);
		assert.equal(planDataDir(dir, true), 'init');
	});
}
```

- [ ] **Step 2:** `pnpm test` fails: module not found.
- [ ] **Step 3: Implement** the constants and `planDataDir`.
- [ ] **Step 4:** `pnpm test` and `pnpm typecheck` pass.
- [ ] **Step 5: Commit** `feat: decide how to open the embedded database`.

### Task 2: Running PostgreSQL in the container

**Files:**
- Modify: `src/runtime/embedded-postgres.ts`, `src/runtime/start.ts`, `src/runtime/healthcheck.ts`, `Dockerfile`

**Interfaces:**
- Consumes: Task 1.
- Produces: `startEmbeddedPostgres(options: { dataDir: string; adopt: boolean; signal: AbortSignal }): Promise<{ exited: Promise<string>; stop(): Promise<void> }>`. It resolves once the `orbitarr` database accepts connections and rejects if the server exits first.

- [ ] **Step 1: Implement `startEmbeddedPostgres`:**
  - On `'init'`: delete `<dataDir>/postgres.new`, run `initdb -D <dataDir>/postgres.new --username=orbitarr --auth=trust --encoding=UTF8 --locale=C`, then rename it to `postgres`. An interrupted first start leaves nothing half made.
  - Delete `<dataDir>/postgres/postmaster.pid`. The container is the only user of the volume ("run a single container per database").
  - Spawn `postgres -D <dataDir>/postgres -c listen_addresses=127.0.0.1 -c unix_socket_directories=` with `stdio: 'inherit'`.
  - Wait for `pg_isready -h 127.0.0.1`, or reject when the process exits.
  - Create the `orbitarr` database if `pg_database` does not list it (`createdb -h 127.0.0.1 -U orbitarr orbitarr`).
  - `stop()` sends `SIGINT` (PostgreSQL fast shutdown) and awaits the exit.
- [ ] **Step 2: Wire `start.ts`:**
  - If `process.env.DATABASE_URL` is empty, call it with `adopt: process.env.ORBITARR_NEW_DATABASE === 'true'`, then set `process.env.DATABASE_URL = EMBEDDED_DATABASE_URL` so migrations, web and worker inherit it. A failure logs `startup failed` and exits 1.
  - Pass `supervise` an abort signal that fires on a stop request **or** when `exited` resolves. In the second case exit 1.
  - Call `stop()` only after `supervise` resolves, and also on the migration failure and stop-during-startup paths.
  - Lower `GRACE_MS` to `22_000`: PostgreSQL needs the rest of the 30 s. The worker's drain is 20 s.
- [ ] **Step 3: `healthcheck.ts`** connects to `process.env.DATABASE_URL || EMBEDDED_DATABASE_URL` (it does not inherit what `start.ts` sets).
- [ ] **Step 4: `Dockerfile`:** base `node:22-alpine3.25`; in the `app` stage replace `postgresql-client` with `postgresql17 postgresql17-client tini`; add `ENTRYPOINT ["/sbin/tini", "-s", "--"]` (`-s` keeps it quiet under Compose `init: true`). Update the comment above the stage.
- [ ] **Step 5: Verify by hand:**

```bash
docker build -t orbitarr:local .
docker run -d --name orb -v orb-data:/data -p 127.0.0.1:4399:4321 orbitarr:local
docker inspect -f '{{.State.Health.Status}}' orb   # healthy within 2 min
docker stop -t 30 orb && docker logs orb           # "database system is shut down" is the last PostgreSQL line, after "Worker stopped"
docker rm orb && docker volume rm orb-data
```

- [ ] **Step 6:** `pnpm test`, `pnpm typecheck`, then **commit** `feat: run PostgreSQL inside the container when no DATABASE_URL is set`.

### Task 3: Smoke test of the image

**Files:**
- Create: `.github/smoke.sh`
- Modify: `.github/workflows/docker.yml` (replace the "Start the stack" step with `sh .github/smoke.sh orbitarr:local`)

**Interfaces:**
- Consumes: the image of Task 2. Usage: `sh .github/smoke.sh <image>`, exit 0 when every case passes. It removes its containers, volumes and network on exit, pass or fail.

- [ ] **Step 1: Write the script** with these cases, each waiting up to 180 s and printing `docker logs` on failure:

| Case | Actions | Must hold |
| --- | --- | --- |
| fresh | run on an empty volume | `healthy` |
| clean restart | insert a row with `psql` in `activity_events`, `docker stop -t 30`, `docker start` | `healthy`, row still there |
| killed | `docker kill`, `docker start` | `healthy`, row still there |
| old installation | volume holding only `auth.secret` | container exits non-zero, logs contain `already has data` |
| adopted | same volume, `-e ORBITARR_NEW_DATABASE=true` | `healthy` |
| external database | `postgres:17-alpine` on a network, `-e DATABASE_URL=postgres://orbitarr@db:5432/orbitarr` | `healthy`, no `/data/postgres` |

- [ ] **Step 2:** `docker build -t orbitarr:local . && sh .github/smoke.sh orbitarr:local` passes (Git Bash: prefix `MSYS_NO_PATHCONV=1`). If "killed" fails, fix `embedded-postgres.ts`, not the test.
- [ ] **Step 3: Commit** `ci: prove the single container before publishing it`.

### Task 4: One service, and the way there

**Files:**
- Modify: `docker-compose.yml`, `src/runtime/deployment.test.ts`, `README.md`, `docs/docker.md`, `AGENTS.md`

**Interfaces:**
- Consumes: `ORBITARR_NEW_DATABASE` (Task 2).

- [ ] **Step 1: Change the test** `has one application service next to the database` into `has a single service`, expecting `['orbitarr']`. `pnpm test` fails.
- [ ] **Step 2: `docker-compose.yml`:** keep only `orbitarr`; remove `db`, `depends_on`, `DATABASE_URL`, `init`, the `orbitarr-db` volume; add `ORBITARR_NEW_DATABASE: ${ORBITARR_NEW_DATABASE:-}`; keep the port line, `stop_grace_period: 30s` and the `orbitarr-data` volume. `pnpm test` passes.
- [ ] **Step 3: README:** quick start sentence, compose example (the new file without comments), drop the paragraph about the passwordless database, `DATABASE_URL` becomes "Optional. Use your own PostgreSQL instead of the embedded one. Required for `pnpm dev`."
- [ ] **Step 4: `docs/docker.md`:**
  - One-container table, and a `docker run` line with `--stop-timeout 30`, the `/data` volume and the `127.0.0.1` port.
  - Backups:

```bash
docker compose exec -T orbitarr pg_dump -h 127.0.0.1 -U orbitarr -d orbitarr --clean --if-exists > orbitarr-db.sql
docker compose exec -T orbitarr tar -C /data --exclude=./postgres -cf - . > orbitarr-data.tar
```

  - Restore: unpack the tar with `docker compose run --rm --no-deps -T orbitarr tar -C /data -xf -`, start with `ORBITARR_NEW_DATABASE=true`, load the dump with `docker compose exec -T orbitarr psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U orbitarr -d orbitarr`, restart.
  - Section **"From the two-container layout"**: dump with the old file still in place (`docker compose exec -T db pg_dump …`), `docker compose down`, replace the file, add `ORBITARR_NEW_DATABASE=true` to `.env`, `docker compose up -d --wait`, load the dump, restart, remove the line from `.env`. The `orbitarr-db` volume is left untouched: it is the way back.
  - External database: keeping the old layout still works; show the `DATABASE_URL` line.
  - Remove the troubleshooting rows that no longer apply; add the "already has data" message.
- [ ] **Step 5: `AGENTS.md`:** the Deployment paragraph describes one container and the `DATABASE_URL` switch.
- [ ] **Step 6: Rehearse the move** on a throwaway project (`-p orbitarr-move`): start the old Compose file, create an account, follow the documented steps, sign in with the same account. Remove the project and its volumes.
- [ ] **Step 7:** `pnpm test`, then **commit** `feat!: single container with an embedded database`.

### Task 5: Publish (only after the owner's yes)

- [ ] **Step 1:** Push `master`, move tag `v0.1.0`, wait for the "Docker image" workflow to succeed.
- [ ] **Step 2:** Update the image digest in the deployment repository. The VPS sets `DATABASE_URL`, so it keeps its database and needs no data move. Moving it to one container is a separate decision.
