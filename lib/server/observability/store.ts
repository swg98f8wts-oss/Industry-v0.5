import { getObservabilityConfig, isObservabilityEnabled } from '@/lib/server/observability/config'

type TimingSummary = {
  count: number
  avgMs: number
  p95Ms: number
  p99Ms: number
  maxMs: number
}

type ObservabilityStore = {
  startedAt: number
  counters: Map<string, number>
  timings: Map<string, number[]>
}

const globalForObservability = globalThis as typeof globalThis & {
  __industryObservabilityStore?: ObservabilityStore
}

function getStore() {
  if (!globalForObservability.__industryObservabilityStore) {
    globalForObservability.__industryObservabilityStore = {
      startedAt: Date.now(),
      counters: new Map(),
      timings: new Map(),
    }
  }

  return globalForObservability.__industryObservabilityStore
}

function roundMs(value: number) {
  return Number(value.toFixed(2))
}

function percentile(values: number[], quantile: number) {
  if (values.length === 0) {
    return 0
  }

  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(sorted.length * quantile) - 1),
  )

  return sorted[index] ?? 0
}

function summarizeTimings(values: number[]): TimingSummary {
  const total = values.reduce((sum, value) => sum + value, 0)

  return {
    count: values.length,
    avgMs: roundMs(total / values.length),
    p95Ms: roundMs(percentile(values, 0.95)),
    p99Ms: roundMs(percentile(values, 0.99)),
    maxMs: roundMs(Math.max(...values)),
  }
}

export function incrementCounter(name: string, amount = 1) {
  if (!isObservabilityEnabled()) {
    return
  }

  const store = getStore()
  store.counters.set(name, (store.counters.get(name) ?? 0) + amount)
}

export function recordTiming(name: string, durationMs: number) {
  if (!isObservabilityEnabled()) {
    return
  }

  const store = getStore()
  const config = getObservabilityConfig()
  const existing = store.timings.get(name) ?? []
  existing.push(durationMs)

  if (existing.length > config.maxSamplesPerMetric) {
    existing.splice(0, existing.length - config.maxSamplesPerMetric)
  }

  store.timings.set(name, existing)
}

export async function observeAsync<T>(name: string, run: () => Promise<T>) {
  const startedAt = performance.now()
  incrementCounter(`${name}.count`)

  try {
    return await run()
  } catch (error) {
    incrementCounter(`${name}.error`)
    throw error
  } finally {
    recordTiming(name, performance.now() - startedAt)
  }
}

function getCounterValue(name: string) {
  return getStore().counters.get(name) ?? 0
}

function buildCacheHitRate(metric: string) {
  const hits = getCounterValue(`cache.hit.${metric}`)
  const misses = getCounterValue(`cache.miss.${metric}`)
  const total = hits + misses

  return {
    hits,
    misses,
    total,
    hitRatePercent: total > 0 ? roundMs((hits / total) * 100) : null,
  }
}

export function getObservabilitySnapshot() {
  const config = getObservabilityConfig()
  const store = getStore()
  const counters = Object.fromEntries(store.counters.entries())
  const timings = Object.fromEntries(
    [...store.timings.entries()].map(([name, values]) => [name, summarizeTimings(values)]),
  )

  const feedRequests = getCounterValue('feed.for_you.request')
  const feedFallbacks = getCounterValue('feed.for_you.fallback')
  const redisBypasses = getCounterValue('redis.bypass.unavailable')
  const redisUnavailable = getCounterValue('redis.unavailable')
  const cacheMetrics = {
    forYouFeed: buildCacheHitRate('feed.for_you.page'),
    followingFeed: buildCacheHitRate('feed.following.page'),
    publicProfileById: buildCacheHitRate('profile.public.id'),
    publicProfileByUsername: buildCacheHitRate('profile.public.username'),
    privateProfile: buildCacheHitRate('profile.private'),
    searchTags: buildCacheHitRate('search.tags'),
    searchTrending: buildCacheHitRate('search.trending'),
  }
  const totalCacheReads = Object.values(cacheMetrics).reduce(
    (sum, metric) => sum + metric.total,
    0,
  )

  const fallbackRatePercent = feedRequests > 0
    ? roundMs((feedFallbacks / feedRequests) * 100)
    : 0
  const redisBypassRatePercent = totalCacheReads > 0
    ? roundMs((redisBypasses / totalCacheReads) * 100)
    : 0

  const alerts = [
    ...(redisUnavailable >= config.redisAlertCount
      ? [{
          severity: 'warn',
          code: 'redis_unavailable',
          message: 'Redis is degrading and the app is bypassing cache frequently.',
          value: redisUnavailable,
          threshold: config.redisAlertCount,
        }]
      : []),
    ...(fallbackRatePercent >= config.feedFallbackAlertRatePercent
      ? [{
          severity: 'warn',
          code: 'feed_fallback_rate',
          message: 'For You feed fallback rate is above the configured threshold.',
          value: fallbackRatePercent,
          threshold: config.feedFallbackAlertRatePercent,
        }]
      : []),
    ...(redisBypassRatePercent >= config.redisBypassAlertRatePercent
      ? [{
          severity: 'warn',
          code: 'redis_bypass_rate',
          message: 'Redis bypass rate is above the configured threshold.',
          value: redisBypassRatePercent,
          threshold: config.redisBypassAlertRatePercent,
        }]
      : []),
  ]

  return {
    generatedAt: new Date().toISOString(),
    startedAt: new Date(store.startedAt).toISOString(),
    counters,
    timings,
    cache: cacheMetrics,
    feed: {
      forYou: {
        requests: feedRequests,
        preparedHits: getCounterValue('feed.for_you.prepared.hit'),
        preparedMisses: getCounterValue('feed.for_you.prepared.miss'),
        fallbacks: feedFallbacks,
        fallbackRatePercent,
        recomputeSuccess: getCounterValue('feed.for_you.recompute.success'),
        recomputeErrors: getCounterValue('feed.for_you.recompute.error'),
        recomputeSkippedCacheDegraded:
          getCounterValue('feed.for_you.recompute.skipped.cache_degraded'),
        recomputeSkippedJobsBacklog:
          getCounterValue('feed.for_you.recompute.skipped.jobs_backlog'),
      },
    },
    redis: {
      unavailableEvents: redisUnavailable,
      bypasses: redisBypasses,
      commandErrors: getCounterValue('redis.command.error'),
      degradedCacheBypasses: getCounterValue('cache.bypass.degraded'),
      bypassRatePercent: redisBypassRatePercent,
    },
    jobs: {
      enqueued: getCounterValue('jobs.enqueued'),
      processed: getCounterValue('jobs.processed'),
      retries: getCounterValue('jobs.retry'),
      failed: getCounterValue('jobs.failed'),
      skippedImmediateCacheDegraded:
        getCounterValue('jobs.process.skipped.immediate.cache_degraded'),
      skippedImmediateBacklog:
        getCounterValue('jobs.process.skipped.immediate.backlog'),
      throttledSchedulerCacheDegraded:
        getCounterValue('jobs.process.throttled.scheduler.cache_degraded'),
      throttledSchedulerBacklog:
        getCounterValue('jobs.process.throttled.scheduler.backlog'),
    },
    alerts,
  }
}
