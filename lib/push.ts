const EXPO_PUSH_TOKEN_PREFIX = 'ExponentPushToken'

export function normalizeExpoPushToken(token: string | null | undefined) {
  if (typeof token !== 'string') {
    return null
  }

  const normalized = token.trim()
  if (!normalized || !normalized.startsWith(EXPO_PUSH_TOKEN_PREFIX)) {
    return null
  }

  return normalized
}

export async function sendPush(token: string, title: string, body: string) {
  const normalizedToken = normalizeExpoPushToken(token)
  if (!normalizedToken) {
    return false
  }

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
  })

  if (!response.ok) {
    const errorText = await response.text().catch(() => '')
    throw new Error(`Expo push request failed: ${response.status} ${errorText}`.trim())
  }

  return true
}
