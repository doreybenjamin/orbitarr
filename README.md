# Orbitarr

Keep track of the talent behind what you watch.

Orbitarr is a self-hosted app that follows actors, directors, and other crew from [TMDB](https://www.themoviedb.org/), keeps their filmographies in your own database, and prepares movies and series for Radarr and Sonarr. It recommends quality profiles and tags from the library you already have. Adding a title is manual: Orbitarr does not search for downloads and never deletes anything from Radarr or Sonarr.

Service keys (TMDB, Radarr, Sonarr) are entered in the Settings page and stored encrypted in the database. The environment is optional for them: a value defined there takes precedence over the one saved in the app.

## Screenshots

![Home: upcoming releases from the people you follow](docs/screenshots/home.png)

![Movie page: metadata, cast, crew and the manual add to Radarr](docs/screenshots/title-detail.png)

![Library: titles already in Radarr, with their quality profile](docs/screenshots/library.png)

More: [talent page](docs/screenshots/talent-detail.png) · [activity](docs/screenshots/activity.png) · [settings](docs/screenshots/settings.png)

Taken from the local [demo environment](#demo-data). Movie data and images come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.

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

Radarr and Sonarr URLs and API keys are set only in Settings. Using TMDB data requires compliance with [TMDB's API terms](https://www.themoviedb.org/api-terms-of-use). This product uses the TMDB API but is not endorsed or certified by TMDB.

## Development

Requirements: Node.js `>=22.12.0`, pnpm, and Docker (for the local database).

```bash
pnpm install
cp .env.example .env   # works as is
pnpm db:up             # starts PostgreSQL and applies the migrations
pnpm dev               # http://localhost:4321
```

On first visit, choose a password at `/setup`, then enter your TMDB key in Settings. To run the background sync, start `pnpm worker` in a second terminal.

**Database schema.** There is a single source of truth: the SQL files in `db/migrations/`, applied in filename order. Drizzle is only the query layer (`src/lib/db/schema.ts`); it does not generate or run migrations. To change the schema, add a new additive `.sql` file there, mirror it in `schema.ts`, and run `pnpm db:up` again: only files not yet applied are run.

**Without Docker**, point `DATABASE_URL` at your own PostgreSQL and apply the files once with `psql`:

```bash
PGHOST=127.0.0.1 PGUSER=orbitarr PGDATABASE=orbitarr MIGRATIONS_DIR=db/migrations sh docker/migrate.sh
```

| Command | What it does |
| --- | --- |
| `pnpm dev` | Dev server reading `.env` |
| `pnpm db:up` / `pnpm db:down` | Start and migrate / stop the local database |
| `pnpm worker` | Background sync loop |
| `pnpm build` | Production build (Node server) |
| `pnpm test` / `pnpm typecheck` | Unit tests / type check |

### Demo data

A separate demo with its own database (port 5434), data directory (`.data/demo`) and a read-only Radarr/Sonarr mock. It does not touch your development database. It needs Docker and a TMDB read access token in `.env.demo`:

```bash
echo "TMDB_ACCESS_TOKEN=your-token" > .env.demo
pnpm demo:seed    # follows six people, builds a sample library and history
pnpm demo:start   # http://localhost:4400, password in demo/demo.env
```

With the demo running, `node --env-file=demo/demo.env demo/capture.mjs` retakes the screenshots (Chrome or Edge required).

To reset it: `docker compose -p orbitarr-demo -f docker-compose.dev.yml down -v`, then seed again.

## Security

Pages and APIs require a signed session, except `/login` and `/setup` (only while no password exists). TMDB, Radarr, and Sonarr are only called from the server, and stored keys are never sent to the browser. Never commit `.env` or real secrets.

## Contributing

Open a pull request against `master` using [Conventional Commits](https://www.conventionalcommits.org/). Run `pnpm test` and `pnpm typecheck` first.

## License

[Apache License 2.0](LICENSE). See [NOTICE](NOTICE).
