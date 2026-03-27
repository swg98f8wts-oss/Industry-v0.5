import { readIntegerEnv } from '@/lib/server/env'

export function getBackgroundJobConfig() {
  return {
    batchSize: readIntegerEnv('BACKGROUND_JOBS_BATCH_SIZE', 8) ?? 8,
    immediateBatchSize: readIntegerEnv('BACKGROUND_JOBS_IMMEDIATE_BATCH_SIZE', 2) ?? 2,
    degradedBatchSize:
      readIntegerEnv('BACKGROUND_JOBS_DEGRADED_BATCH_SIZE', 4) ?? 4,
    retryDelaySeconds: readIntegerEnv('BACKGROUND_JOBS_RETRY_DELAY_SECONDS', 30) ?? 30,
    processingTimeoutSeconds: readIntegerEnv('BACKGROUND_JOBS_PROCESSING_TIMEOUT_SECONDS', 120) ?? 120,
    immediateSkipBacklogThreshold:
      readIntegerEnv('BACKGROUND_JOBS_IMMEDIATE_SKIP_BACKLOG_THRESHOLD', 12) ?? 12,
    recomputeBacklogThreshold:
      readIntegerEnv('BACKGROUND_JOBS_RECOMPUTE_BACKLOG_THRESHOLD', 25) ?? 25,
  }
}
