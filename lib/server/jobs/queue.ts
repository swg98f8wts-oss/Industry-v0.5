import type { DatabaseClient } from '@/lib/server/db'
import { withDbRetry } from '@/lib/server/db'
import { getBackgroundJobConfig } from '@/lib/server/jobs/config'
import type { BackgroundJob, BackgroundJobPayloadMap, BackgroundJobType } from '@/lib/server/jobs/types'
import { incrementCounter } from '@/lib/server/observability/store'

type BackgroundJobRow = {
  id: string
  job_type: BackgroundJobType
  payload: unknown
  attempts: number
  max_attempts: number
}

type BackgroundJobBacklogRow = {
  status: 'pending' | 'processing' | 'failed'
  count: number | string
}

function normalizePayload(
  payload: unknown,
) {
  if (typeof payload === 'string') {
    try {
      return JSON.parse(payload) as BackgroundJobPayloadMap[BackgroundJobType]
    } catch {
      return {} as BackgroundJobPayloadMap[BackgroundJobType]
    }
  }

  return (payload ?? {}) as BackgroundJobPayloadMap[BackgroundJobType]
}

function toJob(row: BackgroundJobRow): BackgroundJob {
  return {
    id: row.id,
    jobType: row.job_type,
    payload: normalizePayload(row.payload),
    attempts: Number(row.attempts ?? 0),
    maxAttempts: Number(row.max_attempts ?? 0),
  }
}

export async function enqueueBackgroundJobInDb<T extends BackgroundJobType>(
  db: DatabaseClient,
  jobType: T,
  payload: BackgroundJobPayloadMap[T],
  options: {
    delaySeconds?: number
    maxAttempts?: number
  } = {},
) {
  const delayInterval = `${Math.max(0, options.delaySeconds ?? 0)} seconds`
  const maxAttempts = Math.max(1, options.maxAttempts ?? 5)

  await db`
    INSERT INTO background_jobs (job_type, payload, status, max_attempts, available_at)
    VALUES (
      ${jobType},
      ${JSON.stringify(payload)}::jsonb,
      'pending',
      ${maxAttempts},
      NOW() + ${delayInterval}::interval
    )
  `

  incrementCounter('jobs.enqueued')
  incrementCounter(`jobs.enqueued.${jobType}`)
}

export async function enqueueBackgroundJob<T extends BackgroundJobType>(
  jobType: T,
  payload: BackgroundJobPayloadMap[T],
  options?: {
    delaySeconds?: number
    maxAttempts?: number
  },
) {
  await withDbRetry((db) => enqueueBackgroundJobInDb(db, jobType, payload, options))
}

export async function claimPendingBackgroundJobs(limit = getBackgroundJobConfig().batchSize) {
  const processingTimeout = `${getBackgroundJobConfig().processingTimeoutSeconds} seconds`

  const rows = await withDbRetry((db) => db<BackgroundJobRow[]>`
    WITH candidate_jobs AS (
      SELECT id
      FROM background_jobs
      WHERE (
        (status = 'pending' AND available_at <= NOW())
        OR (
          status = 'processing'
          AND locked_at IS NOT NULL
          AND locked_at <= NOW() - ${processingTimeout}::interval
        )
      )
      ORDER BY available_at ASC, created_at ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE background_jobs jobs
    SET status = 'processing',
        attempts = jobs.attempts + 1,
        locked_at = NOW(),
        updated_at = NOW()
    FROM candidate_jobs
    WHERE jobs.id = candidate_jobs.id
    RETURNING jobs.id, jobs.job_type, jobs.payload, jobs.attempts, jobs.max_attempts
  `)

  return rows.map(toJob)
}

export async function getBackgroundJobBacklog() {
  const rows = await withDbRetry((db) => db<BackgroundJobBacklogRow[]>`
    SELECT status, COUNT(*) as count
    FROM background_jobs
    WHERE status IN ('pending', 'processing')
    GROUP BY status
  `)

  const pending = Number(rows.find((row) => row.status === 'pending')?.count ?? 0)
  const processing = Number(rows.find((row) => row.status === 'processing')?.count ?? 0)

  return {
    pending,
    processing,
    total: pending + processing,
  }
}

export async function completeBackgroundJob(jobId: string) {
  await withDbRetry((db) => db`
    DELETE FROM background_jobs
    WHERE id = ${jobId}
  `)
}

function truncateErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return message.slice(0, 500)
}

export async function failBackgroundJob(job: BackgroundJob, error: unknown) {
  const errorMessage = truncateErrorMessage(error)
  const retryDelay = `${getBackgroundJobConfig().retryDelaySeconds} seconds`
  const exhausted = job.attempts >= job.maxAttempts

  if (exhausted) {
    await withDbRetry((db) => db`
      UPDATE background_jobs
      SET status = 'failed',
          locked_at = null,
          last_error = ${errorMessage},
          updated_at = NOW()
      WHERE id = ${job.id}
    `)
    incrementCounter('jobs.failed')
    incrementCounter(`jobs.failed.${job.jobType}`)
    return
  }

  await withDbRetry((db) => db`
    UPDATE background_jobs
    SET status = 'pending',
        available_at = NOW() + ${retryDelay}::interval,
        locked_at = null,
        last_error = ${errorMessage},
        updated_at = NOW()
    WHERE id = ${job.id}
  `)
  incrementCounter('jobs.retry')
  incrementCounter(`jobs.retry.${job.jobType}`)
}
