# Orbitarr

Keep track of the talent behind what you watch.

Orbitarr is a self-hosted app that follows actors, directors, and other crew from [TMDB](https://www.themoviedb.org/), keeps their filmographies in your own database, and prepares movies and series for Radarr and Sonarr. It recommends quality profiles and tags from the library you already have. Adding a title is manual: Orbitarr does not search for downloads and never deletes anything from Radarr or Sonarr.

Service keys (TMDB, Radarr, Sonarr) are entered in the Settings page and stored encrypted in the database. The environment is optional for them: a value defined there takes precedence over the one saved in the app.

## Features

- Follow a person and sync their filmography, with per-role automation preferences.
- Home with upcoming titles from people you follow, suggested collaborators, and TMDB trending.
- Upcoming titles with filters (type, person, Radarr/Sonarr presence, year, country).
- Talent pages with filmography filters (including genres).
- Title pages with cast, crew, and a manual add to Radarr or Sonarr (quality profile and tags).
- Library of titles already in Radarr or Sonarr, with hidden titles and an activity log.
- Background sync through a job queue.

## Quick start with Docker

No `.env` file is needed. Create a `docker-compose.yml`:

```yaml
services:
  db:
    image: postgres:17-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: orbitarr
      POSTGRES_DB: orbitarr
      POSTGRES_HOST_AUTH_METHOD: trust   # the database is only reachable inside this Compose network
    volumes:
      - orbitarr-db:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U orbitarr -d orbitarr"]
      interval: 5s
      retries: 10

  migrate:
    image: ghcr.io/doreybenjamin/orbitarr:latest
    depends_on:
      db: { condition: service_healthy }
    environment:
      PGHOST: db
      PGUSER: orbitarr
      PGDATABASE: orbitarr
    entrypoint: ["sh", "docker/migrate.sh"]
    restart: "no"

  web:
    image: ghcr.io/doreybenjamin/orbitarr:latest
    restart: unless-stopped
    depends_on:
      migrate: { condition: service_completed_successfully }
    environment: &env
      DATABASE_URL: postgres://orbitarr@db:5432/orbitarr
    volumes:
      - orbitarr-data:/data
    ports:
      - "4321:4321"

  worker:
    image: ghcr.io/doreybenjamin/orbitarr:latest
    command: ["node_modules/.bin/tsx", "src/worker/index.ts"]
    healthcheck:
      disable: true
    restart: unless-stopped
    depends_on:
      migrate: { condition: service_completed_successfully }
    environment: *env
    volumes:
      - orbitarr-data:/data

volumes:
  orbitarr-db:
  orbitarr-data:
```

Start it:

```bash
docker compose up -d
```

Open [http://localhost:4321](http://localhost:4321). On first visit Orbitarr asks you to choose the sign-in password (do it right away: until then, anyone who can reach the page can set it). Then enter your TMDB, Radarr, and Sonarr keys in Settings.

The encryption key and session secret are generated on first start into the `orbitarr-data` volume. Back that volume up with the database: without the key, saved service keys cannot be decrypted. To build the image yourself, use the repository's `docker-compose.yml` (`docker compose up -d --build`).

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string. Required. |
| `ORBITARR_ENCRYPTION_KEY` | Encrypts keys stored in the database (AES-256-GCM). Required, unless `ORBITARR_DATA_DIR` is set (then generated there). |
| `ORBITARR_AUTH_PASSWORD` | Optional. Fixes the sign-in password from the environment. Without it, you choose one on first visit and it is stored hashed in the database. |
| `ORBITARR_AUTH_SECRET` | Signs the session cookie. Required, unless `ORBITARR_DATA_DIR` is set. |
| `ORBITARR_DATA_DIR` | Directory where missing secrets are generated and kept (`/data` in Docker). |
| `TMDB_ACCESS_TOKEN`, `TMDB_API_KEY`, `TMDB_LANGUAGE` | Optional. Override what is saved in Settings. |
| `LOG_LEVEL` | pino level, default `info`. |
| `SENTRY_DSN`, `PUBLIC_SENTRY_DSN` | Optional error reporting. Nothing is sent when unset. |

Radarr and Sonarr URLs and API keys are set only in Settings. Using TMDB data requires compliance with [TMDB's API terms](https://www.themoviedb.org/api-terms-of-use). This product uses the TMDB API but is not endorsed or certified by TMDB.

## Development

Requirements: Node.js `>=22.12.0` and pnpm.

```bash
pnpm install
cp .env.example .env     # fill it in
# apply supabase/migrations/*.sql, in filename order, to your database
pnpm dev                 # http://localhost:4321
```

| Command | What it does |
| --- | --- |
| `pnpm dev` | Dev server reading `.env` |
| `pnpm build` | Production build (Node server) |
| `pnpm test` / `pnpm typecheck` | Unit tests / type check |
| `pnpm worker` | Background sync loop |

`supabase/migrations/` is the canonical schema history. Apply new migrations to the database before deploying code that needs them.

## Security

Pages and APIs require a signed session, except `/login` and `/setup` (only while no password exists). TMDB, Radarr, and Sonarr are only called from the server, and stored keys are never sent to the browser. Never commit `.env` or real secrets.

## Contributing

Open a pull request against `master` using [Conventional Commits](https://www.conventionalcommits.org/). Run `pnpm test` and `pnpm typecheck` first.

## License

[Apache License 2.0](LICENSE). See [NOTICE](NOTICE).
