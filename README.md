# Orbitarr

Keep track of the talent behind what you watch.

Orbitarr is a self-hosted app that follows actors, directors, and other crew from [TMDB](https://www.themoviedb.org/), keeps their filmographies in your own database, and prepares movies and series for Radarr and Sonarr. Adding a title is manual: Orbitarr does not search for downloads and never deletes anything from Radarr or Sonarr.

Service keys (TMDB, Radarr, Sonarr) are entered in the Settings page and stored encrypted in the database. The TMDB ones can also come from the environment, which then takes precedence over the value saved in the app.

## Screenshots

![Home: upcoming releases from the people you follow](docs/screenshots/home.png)

![Movie page: metadata, cast, crew and the manual add to Radarr](docs/screenshots/title-detail.png)

![Library: titles already in Radarr, with their quality profile](docs/screenshots/library.png)

More: [talent page](docs/screenshots/talent-detail.png) · [activity](docs/screenshots/activity.png) · [settings](docs/screenshots/settings.png)

Taken from the local [demo environment](#demo-data). Movie data and images come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.

## Features

- Follow a person and sync their filmography.
- Home with upcoming titles from people you follow, suggested collaborators, and TMDB trending.
- Upcoming titles with filters (type, person, Radarr/Sonarr presence, year, country).
- Talent pages with filmography filters (including genres).
- Title pages with cast, crew, and a manual add to Radarr or Sonarr (quality profile and tags).
- Library of titles already in Radarr or Sonarr, with hidden titles and an activity log.
- Background sync through a job queue.

## Quick start with Docker

One container, with PostgreSQL inside. No `.env` file is needed.

```bash
mkdir orbitarr && cd orbitarr
curl -fLO https://raw.githubusercontent.com/doreybenjamin/orbitarr/v0.1.0/docker-compose.yml
docker compose up -d
```

Open [http://localhost:4321](http://localhost:4321) on the same machine: by default, Orbitarr is not reachable from the network. On first visit Orbitarr asks you to choose the sign-in username and password (do it right away: until then, anyone who can reach the page can set them). Then enter your TMDB, Radarr, and Sonarr keys in Settings.

**From another machine**, use an SSH tunnel or an HTTPS reverse proxy: sign-in does not work over plain HTTP. See the [Docker guide](docs/docker.md) for access from your network, configuration, backups, updates and troubleshooting.

### Example `docker-compose.yml`

This is the file the command above downloads, without its comments. It runs the `latest` image: `docker compose pull` moves to the newest release, so back up first. Copy it if you would rather write it yourself, for example in a Portainer stack:

```yaml
name: orbitarr

services:
  orbitarr:
    image: ghcr.io/doreybenjamin/orbitarr:${ORBITARR_VERSION:-latest}
    restart: unless-stopped
    stop_grace_period: 30s
    environment:
      DATABASE_URL: ${ORBITARR_DATABASE_URL:-}
      ORBITARR_NEW_DATABASE: ${ORBITARR_NEW_DATABASE:-}
      TMDB_ACCESS_TOKEN: ${TMDB_ACCESS_TOKEN:-}
      TMDB_API_KEY: ${TMDB_API_KEY:-}
      TMDB_LANGUAGE: ${TMDB_LANGUAGE:-}
      ORBITARR_AUTH_USERNAME: ${ORBITARR_AUTH_USERNAME:-}
      ORBITARR_AUTH_PASSWORD: ${ORBITARR_AUTH_PASSWORD:-}
      ORBITARR_AUTH_SECRET: ${ORBITARR_AUTH_SECRET:-}
      ORBITARR_ENCRYPTION_KEY: ${ORBITARR_ENCRYPTION_KEY:-}
      LOG_LEVEL: ${LOG_LEVEL:-info}
    volumes:
      - orbitarr-data:/data
    ports:
      - "${ORBITARR_BIND:-127.0.0.1}:${ORBITARR_PORT:-4321}:4321"

volumes:
  orbitarr-data:
```

**None of the variables is required**: the file works as is, without a `.env` file. `${NAME:-}` takes `NAME` from a `.env` file next to this one and leaves it empty otherwise, which Orbitarr treats as not set. Add only the ones you want to change. If you set `ORBITARR_ENCRYPTION_KEY` or `ORBITARR_AUTH_SECRET` yourself on a new installation, also set `ORBITARR_NEW_DATABASE=true` (see the [Docker guide](docs/docker.md)).

## Configuration

With Docker, every variable is optional. The "required" notes below apply to running outside Docker.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Your own PostgreSQL instead of the one in the image (`ORBITARR_DATABASE_URL` in `.env` with `docker-compose.yml`). Required outside Docker. |
| `ORBITARR_ENCRYPTION_KEY` | Encrypts keys stored in the database (AES-256-GCM). Generated in `ORBITARR_DATA_DIR` when that is set, required otherwise. |
| `ORBITARR_AUTH_PASSWORD` | Optional. Fixes the sign-in password from the environment. Without it, you choose a username and password on first visit; the password is stored hashed in the database. |
| `ORBITARR_AUTH_USERNAME` | Optional. Username that goes with `ORBITARR_AUTH_PASSWORD`, `admin` by default. |
| `ORBITARR_AUTH_SECRET` | Signs the session cookie. Generated in `ORBITARR_DATA_DIR` when that is set, required otherwise. |
| `ORBITARR_DATA_DIR` | Directory where missing secrets are generated and kept (`/data` in Docker). |
| `TMDB_ACCESS_TOKEN`, `TMDB_API_KEY`, `TMDB_LANGUAGE` | Optional. Override what is saved in Settings. |
| `LOG_LEVEL` | pino level, default `info`. |
| `DB_POOL_MAX` | Database connections per process, 1 by default, 10 at most. `docker-compose.yml` does not pass it to the container. |

Radarr and Sonarr URLs and API keys are set only in Settings. Using TMDB data requires compliance with [TMDB's API terms](https://www.themoviedb.org/api-terms-of-use). This product uses the TMDB API but is not endorsed or certified by TMDB.

## Development

Requirements: Node.js `>=22.12.0`, pnpm, and Docker (for the local database).

```bash
pnpm install
cp .env.example .env   # works as is
pnpm db:up             # starts PostgreSQL and applies the migrations
pnpm dev               # http://localhost:4321
```

On first visit, choose a username and a password at `/setup`, then enter your TMDB key in Settings. To run the background sync, start `pnpm worker` in a second terminal.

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
pnpm demo:seed    # follows ten people, builds a sample library and history
pnpm demo:start   # http://localhost:4400, user admin, password in demo/demo.env
```

With the demo running, `node --env-file=demo/demo.env demo/capture.mjs` retakes the screenshots (Chrome or Edge required).

To reset it: `docker compose -p orbitarr-demo -f docker-compose.dev.yml down -v`, then seed again.

## Security

Pages and APIs require a signed session, except `/login` and `/setup` (only while no password exists). TMDB, Radarr, and Sonarr are only called from the server, and stored keys are never sent to the browser. Never commit `.env` or real secrets.

## Contributing

Open a pull request against `master` using [Conventional Commits](https://www.conventionalcommits.org/). Run `pnpm test` and `pnpm typecheck` first.

## License

[Apache License 2.0](LICENSE). See [NOTICE](NOTICE).
