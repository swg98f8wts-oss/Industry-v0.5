import { readIntegerEnv } from '@/lib/server/env'

export function getBackgroundJobConfig() {
  return {
    batchSize: readIntegerEnv('BACKGROUND_JOBS_BATCH_SIZE', 25) ?? 25,
    immediateBatchSize: readIntegerEnv('BACKGROUND_JOBS_IMMEDIATE_BATCH_SIZE', 4) ?? 4,
    retryDelaySeconds: readIntegerEnv('BACKGROUND_JOBS_RETRY_DELAY_SECONDS', 30) ?? 30,
    processingTimeoutSeconds: readIntegerEnv('BACKGROUND_JOBS_PROCESSING_TIMEOUT_SECONDS', 120) ?? 120,
  }
}

