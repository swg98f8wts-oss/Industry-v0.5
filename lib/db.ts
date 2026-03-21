import postgres from 'postgres'

const connectionString = process.env.SUPABASE_DB_URL || process.env.DATABASE_URL

if (!connectionString) {
  throw new Error('Missing SUPABASE_DB_URL or DATABASE_URL')
}

const globalForDb = globalThis as typeof globalThis & {
  __industrySql?: ReturnType<typeof postgres>
}

const createClient = () => postgres(connectionString, {
  ssl: 'require',
  // Session pooler is sensitive to too many concurrent clients from Next routes.
  // A single connection per short-lived client is enough for our request pattern.
  max: 1,
  idle_timeout: 5,
  connect_timeout: 5,
  max_lifetime: 60,
  // Supabase pooler can hang on type discovery/prepared statements from localhost.
  prepare: false,
  fetch_types: false,
  connection: {
    statement_timeout: 10000,
    lock_timeout: 5000,
    idle_in_transaction_session_timeout: 10000,
  },
})

export const sql = globalForDb.__industrySql ?? createClient()

if (process.env.NODE_ENV !== 'production') {
  globalForDb.__industrySql = sql
}

const RETRYABLE_DB_ERROR_CODES = new Set([
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'CONNECTION_CLOSED',
  'CONNECTION_ENDED',
])

export function isRetryableDbError(error: unknown) {
  if (!error || typeof error !== 'object') return false

  const code = 'code' in error && typeof error.code === 'string' ? error.code : null
  if (code && RETRYABLE_DB_ERROR_CODES.has(code)) return true

  const message = 'message' in error && typeof error.message === 'string' ? error.message : ''
  return /timeout|connection.+closed|connection.+reset/i.test(message)
}

export async function withDbRetry<T>(
  run: (db: ReturnType<typeof postgres>) => Promise<T>,
  options: {
    attempts?: number
    baseDelayMs?: number
  } = {},
): Promise<T> {
  const attempts = options.attempts ?? 3
  const baseDelayMs = options.baseDelayMs ?? 150

  let lastError: unknown

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const db = createClient()

    try {
      return await run(db)
    } catch (error) {
      lastError = error
      if (!isRetryableDbError(error) || attempt === attempts) {
        throw error
      }

      await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt))
    } finally {
      await db.end({ timeout: 1 }).catch(() => {})
    }
  }

  throw lastError
}
