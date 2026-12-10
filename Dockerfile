# syntax=docker/dockerfile:1

FROM node:22-alpine3.25 AS base
RUN corepack enable && corepack prepare pnpm@11.22.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm build

# One image, one container: src/runtime/start.ts starts the embedded PostgreSQL (or waits for the one
# of DATABASE_URL), applies db/migrations, then runs the web server and the worker as two processes.
FROM base AS app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321 ORBITARR_DATA_DIR=/data MIGRATIONS_DIR=/app/db/migrations
RUN apk add --no-cache postgresql17 postgresql17-client tini
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json tsconfig.json ./
COPY src ./src
COPY db/migrations ./db/migrations
COPY docker ./docker
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 4321
# Reaps what PostgreSQL and the health checks leave behind. -s: also when Compose adds its own init.
ENTRYPOINT ["/sbin/tini", "-s", "--"]
HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --start-interval=3s CMD ["node", "--import", "tsx", "src/runtime/healthcheck.ts"]
CMD ["node", "--import", "tsx", "src/runtime/start.ts"]
