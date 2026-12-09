# syntax=docker/dockerfile:1

FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@11.22.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm build

# One image, three commands:
#   web (default)  node dist/server/entry.mjs
#   worker         node_modules/.bin/tsx src/worker/index.ts
#   migrate        sh docker/migrate.sh   (needs the PG* variables)
FROM base AS app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321 ORBITARR_DATA_DIR=/data MIGRATIONS_DIR=/app/supabase/migrations
RUN apk add --no-cache postgresql-client
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json tsconfig.json ./
COPY src ./src
COPY supabase/migrations ./supabase/migrations
COPY docker/migrate.sh ./docker/migrate.sh
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 4321
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:4321/login >/dev/null || exit 1
CMD ["node", "dist/server/entry.mjs"]
