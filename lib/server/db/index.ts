import postgres from 'postgres'
import { requireFirstEnv, resolveProvider } from '@/lib/server/env'
import { getObservabilityConfig } from '@/lib/server/observability/config'
import { incrementCounter, recordTiming } from '@/lib/server/observability/store'

export type DatabaseClient = ReturnType<typeof postgres>
export type DatabaseProvider = 'postgres'

type DatabaseAdapter = {
  provider: DatabaseProvider
  getSharedDb: () => DatabaseClient
  withRetry: <T>(
    run: (db: DatabaseClient) => Promise<T>,
    options?: {
      attempts?: number
      baseDelayMs?: number
    },
  ) => Promise<T>
  withIsolatedRetry: <T>(
    run: (db: DatabaseClient) => Promise<T>,
    options?: {
      attempts?: number
      baseDelayMs?: number
    },
  ) => Promise<T>
}

type RetryOptions = {
  attempts?: number
  baseDelayMs?: number
  useSharedOnFirstAttempt: boolean
}

const globalForDb = globalThis as typeof globalThis & {
  __industrySql?: DatabaseClient
}

const RETRYABLE_DB_ERROR_CODES = new Set([
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'CONNECTION_CLOSED',
  'CONNECTION_ENDED',
])

let databaseAdapter: DatabaseAdapter | null = null

function isLocalDatabaseHost(hostname: string) {
  return hostname === 'localhost' || hostname === '127.0.0.1'
}

function isHostedSupabaseHost(hostname: string) {
  return hostname.endsWith('.supabase.co') || hostname.endsWith('.supabase.in')
}

function assertRuntimeConnectionStringPolicy() {
  const databaseUrl = process.env.DATABASE_URL?.trim()
  const legacySupabaseUrl = process.env.SUPABASE_DB_URL?.trim()

  if (databaseUrl && legacySupabaseUrl && databaseUrl !== legacySupabaseUrl) {
    throw new Error(
      'DATABASE_URL and SUPABASE_DB_URL differ. Use one runtime connection string and keep them identical during migration.',
    )
  }

  const resolved = databaseUrl || legacySupabaseUrl
  if (!resolved) {
    return
  }

  let parsed: URL

  try {
    parsed = new URL(resolved)
  } catch {
    return
  }

  const port = parsed.port || '5432'
  if (!isLocalDatabaseHost(parsed.hostname) && isHostedSupabaseHost(parsed.hostname) && port === '5432') {
    throw new Error(
      'Hosted Supabase runtime traffic must use the transaction pooler on :6543. Update DATABASE_URL before starting the server.',
    )
  }
}

function getDbCallerLabel() {
  const stack = new Error().stack?.split('\n') ?? []
  const caller = stack
    .map((line) => line.trim())
    .find((line) =>
      (line.includes('/app/') || line.includes('/lib/'))
      && !line.includes('/lib/server/db/')
      && !line.includes('getDbCallerLabel'),
    )

  return caller ?? 'unknown'
}

function getConnectionString() {
  assertRuntimeConnectionStringPolicy()

  return requireFirstEnv(
    ['DATABASE_URL', 'SUPABASE_DB_URL'],
    'Missing DATABASE_URL (legacy alias SUPABASE_DB_URL is also supported)',
  )
}

function createPostgresClient() {
  return postgres(getConnectionString(), {
    ssl: 'require',
    // Pooled/serverless Postgres endpoints are more reliable with short-lived clients.
    max: 1,
    idle_timeout: 5,
    connect_timeout: 5,
    max_lifetime: 60,
    prepare: false,
    fetch_types: false,
    connection: {
      statement_timeout: 10000,
      lock_timeout: 5000,
      idle_in_transaction_session_timeout: 10000,
    },
  })
}

function getSharedDb() {
  if (!globalForDb.__industrySql) {
    globalForDb.__industrySql = createPostgresClient()
  }

  return globalForDb.__industrySql
}

function invalidateSharedDb() {
  delete globalForDb.__industrySql
}

export function isRetryableDbError(error: unknown) {
  if (!error || typeof error !== 'object') return false

  const code = 'code' in error && typeof error.code === 'string' ? error.code : null
  if (code && RETRYABLE_DB_ERROR_CODES.has(code)) return true

  const message = 'message' in error && typeof error.message === 'string' ? error.message : ''
  return /timeout|max client|connection.+closed|connection.+reset/i.test(message)
}

async function runDbRetry<T>(
  run: (db: DatabaseClient) => Promise<T>,
  {
    attempts = 3,
    baseDelayMs = 150,
    useSharedOnFirstAttempt,
  }: RetryOptions,
): Promise<T> {
  let lastError: unknown

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const useSharedDb = useSharedOnFirstAttempt && attempt === 1
    const db = useSharedDb ? getSharedDb() : createPostgresClient()
    const startedAt = performance.now()

    try {
      const result = await run(db)
      const durationMs = performance.now() - startedAt
      recordTiming('db.operation', durationMs)
      incrementCounter('db.operation.success')

      const slowThreshold = getObservabilityConfig().slowDbOperationMs
      if (durationMs >= slowThreshold) {
        console.warn('Slow DB operation detected:', {
          durationMs: Number(durationMs.toFixed(2)),
          attempt,
          caller: getDbCallerLabel(),
        })
      }

      return result
    } catch (error) {
      const durationMs = performance.now() - startedAt
      recordTiming('db.operation', durationMs)
      incrementCounter('db.operation.error')
      const slowThreshold = getObservabilityConfig().slowDbOperationMs
      if (durationMs >= slowThreshold) {
        console.warn('Slow DB operation failed:', {
          durationMs: Number(durationMs.toFixed(2)),
          attempt,
          caller: getDbCallerLabel(),
          error: error instanceof Error ? error.message : String(error),
        })
      }
      lastError = error
      if (!isRetryableDbError(error) || attempt === attempts) {
        throw error
      }

      if (useSharedDb) {
        invalidateSharedDb()
      }

      await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt))
    } finally {
      if (!useSharedDb) {
        await db.end({ timeout: 1 }).catch(() => {})
      }
    }
  }

  throw lastError
}

function createPostgresDatabaseAdapter(): DatabaseAdapter {
  return {
    provider: 'postgres',
    getSharedDb,
    withRetry: (run, options = {}) =>
      runDbRetry(run, {
        ...options,
        // Reuse a single in-process connection for the common path to avoid
        // saturating Supabase session-mode poolers with connection churn.
        useSharedOnFirstAttempt: true,
      }),
    withIsolatedRetry: (run, options = {}) =>
      runDbRetry(run, {
        ...options,
        // Hydration helpers still get an isolated retry path, but the first
        // attempt should reuse the shared client to keep connection counts low.
        useSharedOnFirstAttempt: true,
      }),
  }
}

export function getDatabaseAdapter() {
  if (databaseAdapter) {
    return databaseAdapter
  }

  const provider = resolveProvider('DB_PROVIDER', ['postgres'] as const, 'postgres')

  switch (provider) {
    case 'postgres':
      databaseAdapter = createPostgresDatabaseAdapter()
      return databaseAdapter
    default:
      throw new Error(`Unsupported DB_PROVIDER: ${provider}`)
  }
}

export function getSharedDatabase() {
  return getDatabaseAdapter().getSharedDb()
}

export async function withDbRetry<T>(
  run: (db: DatabaseClient) => Promise<T>,
  options: {
    attempts?: number
    baseDelayMs?: number
  } = {},
) {
  return getDatabaseAdapter().withRetry(run, options)
}

export async function withIsolatedDbRetry<T>(
  run: (db: DatabaseClient) => Promise<T>,
  options: {
    attempts?: number
    baseDelayMs?: number
  } = {},
) {
  return getDatabaseAdapter().withIsolatedRetry(run, options)
}
