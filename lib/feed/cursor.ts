import type { ForYouCursor } from '@/lib/feed/types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object'
}

export function encodeForYouCursor(cursor: ForYouCursor) {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url')
}

export function decodeForYouCursor(cursor: string | null) {
  if (!cursor) {
    return null
  }

  try {
    const decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as unknown
    if (!isRecord(decoded)) {
      return null
    }

    const snapshotAt = typeof decoded.snapshotAt === 'string' ? decoded.snapshotAt : null
    const score = typeof decoded.score === 'number' ? decoded.score : null
    const createdAt = typeof decoded.createdAt === 'string' ? decoded.createdAt : null
    const id = typeof decoded.id === 'string' ? decoded.id : null

    if (
      !snapshotAt ||
      score === null ||
      !Number.isFinite(score) ||
      !createdAt ||
      !id ||
      Number.isNaN(Date.parse(snapshotAt)) ||
      Number.isNaN(Date.parse(createdAt))
    ) {
      return null
    }

    return {
      snapshotAt,
      score,
      createdAt,
      id,
    } satisfies ForYouCursor
  } catch {
    return null
  }
}
