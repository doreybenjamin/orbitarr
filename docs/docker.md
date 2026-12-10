# Running Orbitarr with Docker Compose

Two containers:

| Service | What it runs |
| --- | --- |
| `orbitarr` | The web app and the background sync worker. Database migrations are applied on every start, before either of them. |
| `db` | PostgreSQL 17, reachable only inside the Compose network. |

The commands below are for a Linux or macOS shell on the machine that runs Docker.

## Install

Requirements: Docker Engine with the Compose plugin.

```bash
mkdir orbitarr && cd orbitarr
curl -fLO https://raw.githubusercontent.com/doreybenjamin/orbitarr/v0.1.0/docker-compose.yml
docker compose up -d
```

Open Orbitarr at `http://localhost:4321`, from the Docker host or through [one of the ways below](#access-it-securely). On first visit, choose the sign-in username and password right away: until then, anyone who can reach the page can set them. Then enter your TMDB, Radarr and Sonarr keys in Settings. All of them are optional to start the app.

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
| `TMDB_ACCESS_TOKEN`, `TMDB_API_KEY`, `TMDB_LANGUAGE` | | Take precedence over the values saved in Settings. |
| `ORBITARR_AUTH_PASSWORD` | | Fixes the sign-in password. Without it, you choose a username and password on first visit. |
| `ORBITARR_AUTH_USERNAME` | `admin` | Username that goes with `ORBITARR_AUTH_PASSWORD`. Ignored without it. |
| `ORBITARR_AUTH_SECRET`, `ORBITARR_ENCRYPTION_KEY` | generated | Session signing and encryption of saved keys. Changing the encryption key makes saved keys unreadable. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error`. |

Radarr and Sonarr are configured in Settings only. If they run on the Docker host, `localhost` does not reach them from the container: use the host's network address.

## Data and backups

| Volume | Content |
| --- | --- |
| `orbitarr_orbitarr-db` | The database. |
| `orbitarr_orbitarr-data` | The generated encryption key and session secret. |

Back up both together: without the key, saved service keys cannot be decrypted.

```bash
docker compose exec -T db pg_dump -U orbitarr -d orbitarr --clean --if-exists > orbitarr-db.sql
docker compose exec -T orbitarr tar -C /data -cf - . > orbitarr-data.tar
```

To restore into a new installation, from the folder holding `docker-compose.yml` and the two files:

```bash
docker compose up -d --wait db
docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U orbitarr -d orbitarr < orbitarr-db.sql
docker compose run --rm --no-deps -T orbitarr tar -C /data -xf - < orbitarr-data.tar
docker compose up -d
```

`docker compose down` keeps the volumes. `docker compose down -v` deletes them, and your data with them.

## Update

Back up first: migrations cannot be undone, so going back to an older version means restoring the backup.

The Compose file runs the `latest` image, so pulling moves to the newest release. If you set `ORBITARR_VERSION` in `.env`, change it first. Then:

```bash
docker compose pull
docker compose up -d
```

### From an installation made before 0.1.0

The port used to be published on every interface. It is now published on `127.0.0.1` only. If you reach Orbitarr through another machine's reverse proxy or from your network, add `ORBITARR_BIND` to `.env` before updating (see [Access it securely](#access-it-securely)).

#### From the four-service layout (`db`, `migrate`, `web`, `worker`)

Replace `docker-compose.yml`, keep the project name (`orbitarr`) so the same volumes are used, then remove the old containers before starting:

```bash
docker compose down --remove-orphans
docker compose up -d
```

Running `up -d` without `down` first fails with "port is already allocated" and leaves a container without a network; the two commands above also repair that.

## Troubleshoot

```bash
docker compose ps
docker compose logs -f orbitarr
docker inspect -f '{{range .State.Health.Log}}{{.Output}}{{end}}' orbitarr-orbitarr-1
```

| Symptom | What it means |
| --- | --- |
| `waiting for PostgreSQL` in the logs | The database is not reachable yet. The app starts by itself once it is. |
| `startup failed` and the container restarts | A migration failed; the error is just above. Nothing from the failing file is kept. |
| `unhealthy`, "database is unreachable" | PostgreSQL is down. The app recovers when it is back. |
| `unhealthy`, "worker has made no progress" | A sync is stuck. Run `docker compose restart orbitarr`. |
| `web exited unexpectedly` or `worker exited unexpectedly` | One of the two processes crashed; the container restarts both. |
| Back to the sign-in page after a correct password | You are on plain HTTP: see [Access it securely](#access-it-securely). |

Docker reports an unhealthy container but does not restart it on its own.

Run a single `orbitarr` container per database.

## Build from source

For contributors, from a clone of the repository:

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

## Publishing the image

`.github/workflows/docker.yml` publishes `ghcr.io/doreybenjamin/orbitarr` when a `v*` tag is pushed. The tag must match `version` in `package.json`, and the stack must start healthy before the image is pushed. To release a new version, change it in `package.json`, this page and the README (`pnpm test` checks the README's download link).
