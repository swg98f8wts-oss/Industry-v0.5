const PERSISTED_MEDIA_PROTOCOLS = new Set(['http:', 'https:'])

function normalizeAllowedUrl(
  value: string | null | undefined,
  allowedProtocols: Set<string>,
) {
  if (typeof value !== 'string') {
    return null
  }

  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }

  try {
    const url = new URL(trimmed)
    if (!allowedProtocols.has(url.protocol)) {
      return null
    }

    return url.toString()
  } catch {
    return null
  }
}

export function normalizePersistedMediaUrl(value: string | null | undefined) {
  return normalizeAllowedUrl(value, PERSISTED_MEDIA_PROTOCOLS)
}

export function sanitizeRenderableMediaUrl(
  value: string | null | undefined,
  options?: {
    allowBlob?: boolean
  },
) {
  const allowedProtocols = new Set(PERSISTED_MEDIA_PROTOCOLS)
  if (options?.allowBlob) {
    allowedProtocols.add('blob:')
  }

  return normalizeAllowedUrl(value, allowedProtocols)
}
