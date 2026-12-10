# Agent instructions

## Deployment

Orbitarr is deployed with Docker only: `docker-compose.yml` runs one `orbitarr` container, whose image is built by `Dockerfile`. `src/runtime/start.ts` starts the PostgreSQL of the image in `/data/postgres` (or, when `DATABASE_URL` is set, waits for that server), applies the migrations, then runs the web server and the worker as two processes. `.github/smoke.sh <image>` checks the image. Do not add code or settings for another hosting platform. See `docs/docker.md`.

## Cursor cloud environment

- Install: `bash .cursor/install.sh` (already run at boot if the environment is prebuilt). It uses a system PostgreSQL instead of the Compose `db` service of `docker-compose.dev.yml`, then applies the schema with the same `docker/migrate.sh` as the deployment.
- Dev server: `pnpm dev` → http://localhost:4321
- Checks: `pnpm typecheck`, `pnpm test`, `pnpm build`
- Local setup outside Cursor: `cp .env.example .env && pnpm db:up && pnpm dev` (see README, Development).

Do not modify `src/lib/server/auth.ts` or other files outside the scope of the task.

## Database migrations

The canonical history is `db/migrations/`; `src/lib/db/schema.ts` (Drizzle) is only the query layer.

- To change the schema, add a new additive `.sql` file there and mirror it in `schema.ts`, in the same PR.
- Never edit or rename a migration that has already been released: `docker/migrate.sh` tracks applied files by name.
- In Docker, the application container applies the migrations on every start, before the web server and the worker, so updating the stack applies the schema before the new code runs.
- Check with the `orbitarr_applied_migrations` table. SQL error `42703` in the logs means a migration is missing from the image or was not applied.
