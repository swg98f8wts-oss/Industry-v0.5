# Feed Precompute Notes

This project now supports a semi-precomputed `For You` pipeline:

1. background recompute prepares ranked candidate snapshots in Redis
2. feed requests read prepared candidates first
3. requests hydrate only the visible posts, polls, and tags
4. if Redis or snapshots are unavailable, the app falls back to the lightweight realtime path

## Internal recompute route

Use the protected route below from cron or any scheduler:

```bash
curl -H "Authorization: Bearer $FEED_RECOMPUTE_SECRET" \
  "http://localhost:3000/api/internal/feed/recompute?limit=25&includeGuest=1"
```

Options:

- `userId=<uuid>` recomputes a single user
- `limit=<n>` recomputes a recent active-user batch
- `includeGuest=1` also refreshes the guest snapshot

## Suggested schedule

- every 3-5 minutes for active-user batches
- additionally, write actions already trigger post-response refresh for affected users

## Required env

- `FEED_PRECOMPUTE_ENABLED`
- `FEED_PRECOMPUTE_CANDIDATE_TTL_SECONDS`
- `FEED_PRECOMPUTE_LOCK_TTL_SECONDS`
- `FEED_PRECOMPUTE_TARGET_CANDIDATES`
- `FEED_PRECOMPUTE_CRON_BATCH_SIZE`
- `FEED_PRECOMPUTE_ACTIVE_LOOKBACK_DAYS`
- `FEED_RECOMPUTE_SECRET`
