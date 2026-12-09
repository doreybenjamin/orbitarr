# Agent instructions

## Cloud agent environment

- Install: `bash .cursor/install.sh` (already run at boot if the environment is prebuilt).
- Dev server: `pnpm dev` → http://localhost:4321
- Tests: `pnpm test`, `pnpm build`
- Local auth: see README, Development.

Do not modify `src/lib/server/auth.ts` or other files outside the scope of the task.

## Apply database migrations before deploying

**Required reminder**: any PR that changes the SQL schema must apply its migration to the database **before** the code that depends on it is deployed.

### When this applies

- A new or modified file in `supabase/migrations/`
- A change in `src/lib/db/schema.ts` (Drizzle) that adds columns, tables, indexes, or constraints used by the code

### Procedure

1. **Identify** the migrations to apply (files added or modified under `supabase/migrations/`).
2. **Apply** them to the production database dedicated to this app:
   - Supabase MCP: `apply_migration` with the file's SQL, or
   - CLI: `supabase db push` (linked to this app's project), or
   - Self-hosted Docker: `docker compose up` re-runs the `migrate` service, which applies each new file once.
3. **Verify** the migration is in place (`list_migrations`, or `information_schema.columns` / `pg_indexes` for the expected column or table).
4. **Only then** merge the PR or let the deployment ship code that reads or writes those columns.

### Never

- Merge or deploy Drizzle/SQL code that references a column missing in production (for example the `vote_average` regression: SQL error `42703`, 5xx pages).
- Treat `pnpm db:generate` or the Drizzle snapshot as the production source of truth. The canonical history is `supabase/migrations/` (see README).

### Recommended order

```
production migration → merge PR → deploy → smoke test the touched route
```

If a PR was merged without its migration, apply it **immediately**, then check the logs for `42703` and `db_operation`.
