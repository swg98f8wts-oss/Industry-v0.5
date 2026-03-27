# Local Test Supabase

This repo should use a separate Supabase environment from the production app.

## Recommended modes

### 1. Separate hosted Supabase project

Use this when you want local development against a clean hosted database.

1. Authenticate the CLI:
```bash
supabase login
```
2. List organizations:
```bash
supabase orgs list
```
3. Create a dedicated project:
```bash
supabase projects create industry-ideas-local \
  --org-id YOUR_ORG_ID \
  --region eu-central-1 \
  --db-password 'CHOOSE_A_STRONG_DB_PASSWORD'
```
4. Put the new pooler connection string into `.env.local` as `DATABASE_URL`.
   If you still use `SUPABASE_DB_URL` for older scripts, keep it identical to `DATABASE_URL`.
5. Apply this repo's migrations:
```bash
pnpm supabase:db:push:test
```
6. If the Supabase CLI stalls against the hosted pooler, use the repo bootstrap instead:
```bash
pnpm supabase:bootstrap:test
```

### 2. Fully local Supabase stack

Use this when you want zero hosted dependencies.

Prerequisite: Docker Desktop / Docker Engine must be installed and running.

1. Start the local stack:
```bash
supabase start
```
2. Use the local Postgres URL from:
```bash
supabase status -o env
```
3. Put that URL into `.env.local` as `DATABASE_URL`.
   If you still use `SUPABASE_DB_URL` for older scripts, keep it identical to `DATABASE_URL`.

The default local Postgres URL is typically:
```bash
postgresql://postgres:postgres@127.0.0.1:54322/postgres
```

## Notes

- `.env.local` for this repo should point only to the local/test Supabase project.
- Keep production credentials outside this repo's active `.env.local`.
- OAuth credentials are optional. For local ideas, you can leave providers disabled.
