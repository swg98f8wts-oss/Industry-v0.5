# Runtime Ops

## Internal scheduled routes

The app exposes internal routes protected by `INTERNAL_API_SECRET` (or `FEED_RECOMPUTE_SECRET` as a fallback):

- `GET/POST /api/internal/feed/recompute`
- `GET/POST /api/internal/jobs/process`
- `GET /api/internal/ops/metrics`

Use any platform scheduler to hit these routes in production. The routes are provider-agnostic; only the scheduler is hosting-specific.

## Recommended schedules

- Feed recompute: every 5 minutes on free infrastructure
- Background jobs processor: every 5 minutes on free infrastructure
- Metrics scrape / health check: every 1-5 minutes

## Free-friendly production mode

If you host the app on Vercel Hobby, do not rely on Vercel Cron for high-frequency jobs. Instead, use an external free scheduler to hit the internal routes.

This repository includes a GitHub Actions workflow that does exactly that:

- jobs processor first
- feed recompute second
- every 5 minutes
- one non-overlapping run at a time

This keeps request traffic lighter without requiring a paid scheduler.

## Example scheduler commands

Set:

- `APP_BASE_URL=https://your-app.example.com`
- `INTERNAL_API_SECRET=...`

Then schedule:

```bash
pnpm ops:feed:recompute
pnpm ops:jobs:process
pnpm ops:metrics
```

## Recommended production limits

These values are intentionally conservative for free infrastructure:

- `FEED_PRECOMPUTE_CRON_BATCH_SIZE=12`
- `BACKGROUND_JOBS_BATCH_SIZE=8`
- `BACKGROUND_JOBS_IMMEDIATE_BATCH_SIZE=2`
- `BACKGROUND_JOBS_DEGRADED_BATCH_SIZE=4`
- `BACKGROUND_JOBS_IMMEDIATE_SKIP_BACKLOG_THRESHOLD=12`
- `BACKGROUND_JOBS_RECOMPUTE_BACKLOG_THRESHOLD=25`

Behavior:

- immediate after-response jobs skip entirely if Redis is degraded
- immediate after-response jobs also skip if backlog is already high
- scheduled jobs continue to run, but with a smaller batch when Redis is degraded or backlog is already elevated
- feed recompute skips when jobs backlog is too high, so the system drains work before creating more

## Database connection policy

Runtime app traffic must use `DATABASE_URL` pointed at the Supabase transaction pooler on `:6543`.

The server now fails fast if:

- hosted Supabase runtime traffic uses `:5432`
- `DATABASE_URL` and `SUPABASE_DB_URL` are both present but point to different URLs

This prevents a partial migration where one code path still burns connections through the old session-mode endpoint.

## What to monitor

- `/api/posts` p95 / p99
- `/api/users/search` p95 / p99
- `/api/search/tags` p95 / p99
- `feed.for_you.fallbackRatePercent`
- Redis unavailable / bypass counters
- background job `failed` / `retry`
