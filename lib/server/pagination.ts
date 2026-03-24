export type CreatedAtCursor = {
  createdAt: string
  id: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object'
}

export function encodeCreatedAtCursor(cursor: CreatedAtCursor) {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url')
}

export function decodeCreatedAtCursor(cursor: string | null) {
  if (!cursor) {
    return null
  }

  try {
    const decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as unknown
    if (!isRecord(decoded)) {
      return null
    }

    const createdAt = typeof decoded.createdAt === 'string' ? decoded.createdAt : null
    const id = typeof decoded.id === 'string' ? decoded.id : null

    if (!createdAt || !id || Number.isNaN(Date.parse(createdAt))) {
      return null
    }

    return {
      createdAt,
      id,
    } satisfies CreatedAtCursor
  } catch {
    return null
  }
}
