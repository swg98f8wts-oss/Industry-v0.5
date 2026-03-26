# Runtime Ops

## Internal scheduled routes

The app exposes internal routes protected by `INTERNAL_API_SECRET` (or `FEED_RECOMPUTE_SECRET` as a fallback):

- `GET/POST /api/internal/feed/recompute`
- `GET/POST /api/internal/jobs/process`
- `GET /api/internal/ops/metrics`

Use any platform scheduler to hit these routes in production. The routes are provider-agnostic; only the scheduler is hosting-specific.

## Recommended schedules

- Feed recompute: every 2-5 minutes
- Background jobs processor: every 1 minute
- Metrics scrape / health check: every 1-5 minutes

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

## What to monitor

- `/api/posts` p95 / p99
- `/api/users/search` p95 / p99
- `/api/search/tags` p95 / p99
- `feed.for_you.fallbackRatePercent`
- Redis unavailable / bypass counters
- background job `failed` / `retry`

