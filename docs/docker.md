# Running Orbitarr with Docker Compose

One container, `orbitarr`, running PostgreSQL 17, the web app and the background sync worker. Database migrations are applied on every start. The database listens inside the container only.

The commands below are for a Linux or macOS shell on the machine that runs Docker.

## Install

Requirements: Docker Engine with the Compose plugin.

```bash
mkdir orbitarr && cd orbitarr
curl -fLO https://raw.githubusercontent.com/doreybenjamin/orbitarr/v0.1.0/docker-compose.yml
docker compose up -d
```

Without Compose:

```bash
docker run -d --name orbitarr --restart unless-stopped --stop-timeout 30 \
  -p 127.0.0.1:4321:4321 -v orbitarr_orbitarr-data:/data \
  ghcr.io/doreybenjamin/orbitarr:latest
```

Open Orbitarr at `http://localhost:4321`, from the Docker host or through [one of the ways below](#access-it-securely). On first visit, choose the sign-in username and password right away: until then, anyone who can reach the page can set them. Then enter your TMDB, Radarr and Sonarr keys in Settings. All of them are optional to start the app.

Logging out signs you out on every device, and so does changing the password.

## Access it securely

**The port is published on `127.0.0.1` only**, so a new installation cannot be reached from the network. Choose the password first, then open access if you need it.

**Sign-in needs HTTPS, except on `localhost`.** The session cookie is marked `Secure`, so browsers discard it over plain HTTP from another machine, and you are sent back to the sign-in page.

- **SSH tunnel**, the quickest from another computer, no domain name needed: `ssh -L 4321:localhost:4321 user@your-server`, then open `http://localhost:4321`.

- **Reverse proxy on the same machine (recommended for daily use).** Put Orbitarr behind a proxy that terminates TLS; the default port setting is already right. With [Caddy](https://caddyserver.com/):

  ```text
  orbitarr.example.com {
  	reverse_proxy 127.0.0.1:4321
  }
  ```

  With nginx, forward the original host and scheme:

  ```text
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_pass http://127.0.0.1:4321;
  ```

- **Reverse proxy elsewhere**, on another machine or in a container that connects through the host's network address: publish the port where the proxy can reach it, with `ORBITARR_BIND` in `.env` set to the server's LAN address, for example `ORBITARR_BIND=192.168.1.10`. `0.0.0.0` publishes it on every interface. Do this after choosing the password.

Docker Engine releases older than 28.0 can let machines on the same network segment reach a port published on `127.0.0.1`: keep Docker up to date.

Orbitarr is built for one household. Prefer a VPN to exposing it on the public internet.

## Configure

Everything is optional. Put the variables you need in a `.env` file next to `docker-compose.yml`, then run `docker compose up -d`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `ORBITARR_VERSION` | `latest` | Image tag to run. Set a release, such as `v0.1.0`, to stay on it. |
| `ORBITARR_PORT` | `4321` | Port published on the host. |
| `ORBITARR_BIND` | `127.0.0.1` | Host address the port is published on. The default allows this machine only. |
| `ORBITARR_DATABASE_URL` | embedded | Connection string of your own PostgreSQL. Passed to the container as `DATABASE_URL`. |
| `ORBITARR_NEW_DATABASE` | | `true` lets a data volume without a database start an empty one. Needed once for [moving from two containers](#from-the-two-container-layout), restoring, or a new installation with `ORBITARR_AUTH_SECRET` or `ORBITARR_ENCRYPTION_KEY` set. |
| `TMDB_ACCESS_TOKEN`, `TMDB_API_KEY`, `TMDB_LANGUAGE` | | Take precedence over the values saved in Settings. |
| `ORBITARR_AUTH_PASSWORD` | | Fixes the sign-in password. Without it, you choose a username and password on first visit. |
| `ORBITARR_AUTH_USERNAME` | `admin` | Username that goes with `ORBITARR_AUTH_PASSWORD`. Ignored without it. |
| `ORBITARR_AUTH_SECRET`, `ORBITARR_ENCRYPTION_KEY` | generated | Session signing and encryption of saved keys. Changing the encryption key makes saved keys unreadable. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error`. |

Radarr and Sonarr are configured in Settings only. If they run on the Docker host, `localhost` does not reach them from the container: use the host's network address.

## Data and backups

The `orbitarr_orbitarr-data` volume holds everything: the database (`/data/postgres`), the encryption key and the session secret.

Back up with a dump and a copy of the other files. Copying `/data/postgres` while PostgreSQL runs gives an unusable backup.

```bash
docker compose exec -T orbitarr pg_dump -h 127.0.0.1 -U orbitarr -d orbitarr --clean --if-exists > orbitarr-db.sql
docker compose exec -T orbitarr tar -C /data --exclude=./postgres -cf - . > orbitarr-data.tar
```

Keep both: without the key, saved service keys cannot be decrypted.

To restore into a new installation, from the folder holding `docker-compose.yml` and the two files. Keep it out of reach until the dump is loaded (no `ORBITARR_BIND`, reverse proxy stopped): until then the new database has no account, and anyone who opens the page can set one.

```bash
docker compose run --rm --no-deps -T orbitarr tar -C /data -xf - < orbitarr-data.tar
ORBITARR_NEW_DATABASE=true docker compose up -d --wait
docker compose exec -T orbitarr psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U orbitarr -d orbitarr < orbitarr-db.sql
docker compose restart orbitarr
```

`docker compose down` keeps the volume. `docker compose down -v` deletes it, and your data with it.

## Update

Back up first: migrations cannot be undone, so going back to an older version means restoring the backup.

The Compose file runs the `latest` image, so pulling moves to the newest release. If you set `ORBITARR_VERSION` in `.env`, change it first. Then:

```bash
docker compose pull
docker compose up -d
```

### From the two-container layout

Earlier Compose files ran PostgreSQL in a second container, `db`. **You do not have to change anything**: a Compose file that sets `DATABASE_URL` keeps using that database, also with the new image.

To move to one container, run these in your installation folder. As for a restore, keep Orbitarr out of reach until the dump is loaded.

```bash
# 1. With the old docker-compose.yml still in place, stop the app and dump the database.
docker compose stop orbitarr
docker compose exec -T db pg_dump -U orbitarr -d orbitarr --clean --if-exists > orbitarr-db.sql
docker compose down

# 2. Take the new file.
curl -fLO https://raw.githubusercontent.com/doreybenjamin/orbitarr/v0.1.0/docker-compose.yml

# 3. Start an empty embedded database, then load the dump into it.
ORBITARR_NEW_DATABASE=true docker compose up -d --wait
docker compose exec -T orbitarr psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U orbitarr -d orbitarr < orbitarr-db.sql
docker compose restart orbitarr
```

The username, password and saved keys are kept. The old database stays in the `orbitarr_orbitarr-db` volume: to go back, put the old file back. Delete that volume once you are satisfied.

Installations made before 0.1.0 also published the port on every interface. It is now published on `127.0.0.1` only: if you reach Orbitarr from your network or through another machine's reverse proxy, add `ORBITARR_BIND` to `.env` once the dump is loaded, then run `docker compose up -d` (see [Access it securely](#access-it-securely)).

## Troubleshoot

```bash
docker compose ps
docker compose logs -f orbitarr
docker inspect -f '{{range .State.Health.Log}}{{.Output}}{{end}}' orbitarr-orbitarr-1
```

| Symptom | What it means |
| --- | --- |
| `already has data but no embedded database` | You replaced a two-container file. Follow [the move](#from-the-two-container-layout). |
| `PostgreSQL did not start`, or `initdb` fails | The error is just above. A folder mounted on `/data` must belong to user 1000, and network or Windows shares do not work: prefer a named volume. |
| `waiting for PostgreSQL` in the logs | Your own database (`DATABASE_URL`) is not reachable yet. The app starts by itself once it is. |
| `startup failed` and the container restarts | The error is just above. A failing migration leaves nothing from its file behind. |
| `unhealthy`, "database is unreachable" | PostgreSQL is down. |
| `unhealthy`, "worker has made no progress" | A sync is stuck. Run `docker compose restart orbitarr`. |
| `web exited unexpectedly`, `worker exited unexpectedly` or `PostgreSQL exited unexpectedly` | One of the processes crashed; the container restarts them all. |
| Back to the sign-in page after a correct password | You are on plain HTTP: see [Access it securely](#access-it-securely). |

Docker reports an unhealthy container but does not restart it on its own.

Run a single `orbitarr` container per database.

## Build from source

For contributors, from a clone of the repository:

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

## Publishing the image

`.github/workflows/docker.yml` publishes `ghcr.io/doreybenjamin/orbitarr` when a `v*` tag is pushed. The tag must match `version` in `package.json`, and `.github/smoke.sh` must pass before the image is pushed. To release a new version, change it in `package.json`, this page and the README (`pnpm test` checks the README's download link).
