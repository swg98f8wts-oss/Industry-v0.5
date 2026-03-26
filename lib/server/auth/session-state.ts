import { withDbRetry } from '@/lib/server/db'

export async function getSessionVersion(userId: string) {
  const rows = await withDbRetry((db) => db`
    SELECT session_version
    FROM users
    WHERE id = ${userId}
    LIMIT 1
  `)

  if (rows.length === 0) {
    return null
  }

  return Number(rows[0].session_version ?? 0)
}

export async function bumpSessionVersion(userId: string) {
  const rows = await withDbRetry((db) => db`
    UPDATE users
    SET session_version = COALESCE(session_version, 0) + 1,
        updated_at = NOW()
    WHERE id = ${userId}
    RETURNING session_version
  `)

  if (rows.length === 0) {
    throw new Error('User not found')
  }

  return Number(rows[0].session_version ?? 0)
}
