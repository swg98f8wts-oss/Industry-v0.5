const EXPO_PUSH_TOKEN_PATTERN = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/
const EXPO_PUSH_TIMEOUT_MS = 5_000

type ExpoPushResponse = {
  data?: Array<{
    status?: string
    message?: string
    details?: unknown
  }>
  errors?: Array<{
    message?: string
  }>
}

export function normalizeExpoPushToken(token: string | null | undefined) {
  if (typeof token !== 'string') {
    return null
  }

  const normalized = token.trim()
  if (!normalized || !EXPO_PUSH_TOKEN_PATTERN.test(normalized)) {
    return null
  }

  return normalized
}

export async function sendPush(token: string, title: string, body: string) {
  const normalizedToken = normalizeExpoPushToken(token)
  if (!normalizedToken) {
    return false
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), EXPO_PUSH_TIMEOUT_MS)

  try {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: normalizedToken,
        sound: 'default',
        title,
        body,
      }),
      signal: controller.signal,
    })

    const raw = await response.text().catch(() => '')
    let parsed: ExpoPushResponse | null = null

    if (raw) {
      try {
        parsed = JSON.parse(raw) as ExpoPushResponse
      } catch {
        parsed = null
      }
    }

    if (!response.ok) {
      throw new Error(`Expo push request failed: ${response.status} ${raw}`.trim())
    }

    const ticketError = parsed?.data?.find((item) => item.status === 'error')
    if (ticketError) {
      throw new Error(ticketError.message || 'Expo push ticket returned an error')
    }

    const topLevelError = parsed?.errors?.[0]?.message
    if (topLevelError) {
      throw new Error(topLevelError)
    }

    return true
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Expo push request timed out')
    }

    throw error
  } finally {
    clearTimeout(timeout)
  }
}
