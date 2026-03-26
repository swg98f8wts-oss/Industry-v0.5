import { readBooleanEnv, readFloatEnv, readIntegerEnv } from '@/lib/server/env'

export function isObservabilityEnabled() {
  return readBooleanEnv('OBSERVABILITY_ENABLED', true)
}

export function getObservabilityConfig() {
  return {
    maxSamplesPerMetric: readIntegerEnv('OBS_MAX_SAMPLES_PER_METRIC', 300) ?? 300,
    slowDbOperationMs: readIntegerEnv('OBS_DB_SLOW_OPERATION_MS', 250) ?? 250,
    redisAlertCount: readIntegerEnv('OBS_ALERT_REDIS_UNAVAILABLE_COUNT', 3) ?? 3,
    feedFallbackAlertRatePercent:
      readFloatEnv('OBS_ALERT_FEED_FALLBACK_RATE_PERCENT', 10) ?? 10,
    redisBypassAlertRatePercent:
      readFloatEnv('OBS_ALERT_REDIS_BYPASS_RATE_PERCENT', 5) ?? 5,
  }
}

