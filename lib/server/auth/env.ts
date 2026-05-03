import { readEnv, readFirstEnv, resolveProvider } from '../env'

const DEV_AUTH_SECRET = 'industry-dev-auth-secret'

export type AuthProvider = 'authjs'
export type OAuthProviderName = 'google' | 'apple'
export type MobileGooglePlatform = 'android' | 'ios'

const OAUTH_ENV_KEYS: Record<OAuthProviderName, [string, string]> = {
  google: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  apple: ['APPLE_CLIENT_ID', 'APPLE_CLIENT_SECRET'],
}

export function getAuthProvider() {
  return resolveProvider('AUTH_PROVIDER', ['authjs'] as const, 'authjs')
}

export function getAuthUrl() {
  return readFirstEnv(['AUTH_URL', 'NEXTAUTH_URL']) ?? ''
}

export function getAuthSecret() {
  const secret = readEnv('AUTH_SECRET')
  if (secret) return secret

  if (process.env.NODE_ENV === 'production') {
    return undefined
  }

  const authUrl = getAuthUrl()
  const localAuthUrl = authUrl.length === 0 || /localhost|127\.0\.0\.1/.test(authUrl)
  return localAuthUrl ? DEV_AUTH_SECRET : undefined
}

export function getOAuthCredentials(provider: OAuthProviderName) {
  const [clientIdKey, clientSecretKey] = OAUTH_ENV_KEYS[provider]
  const clientId = readEnv(clientIdKey)
  const clientSecret = readEnv(clientSecretKey)

  if (!clientId || !clientSecret) {
    return null
  }

  return { clientId, clientSecret }
}

function splitEnvList(value: string | undefined) {
  if (!value) {
    return []
  }

  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

export function getGoogleIdTokenAllowedClientIds(platform?: MobileGooglePlatform) {
  const platformClientId = platform === 'ios'
    ? readEnv('GOOGLE_IOS_CLIENT_ID')
    : platform === 'android'
      ? readEnv('GOOGLE_ANDROID_CLIENT_ID')
      : undefined

  return Array.from(new Set([
    readEnv('GOOGLE_CLIENT_ID'),
    platformClientId,
    ...splitEnvList(readEnv('GOOGLE_MOBILE_CLIENT_IDS')),
  ].filter((value): value is string => typeof value === 'string' && value.length > 0)))
}

export function getVkClientId() {
  return readEnv('VK_CLIENT_ID')
}

export function getVkWebRedirectUri(baseUrl?: string) {
  const configuredRedirectUri = readEnv('VK_WEB_REDIRECT_URI')
  if (configuredRedirectUri) {
    return configuredRedirectUri
  }

  const authUrl = getAuthUrl() || baseUrl
  if (!authUrl) {
    return undefined
  }

  return new URL('/api/auth/vk/callback', authUrl).toString()
}

export function getVkMobileRedirectUris() {
  return splitEnvList(readFirstEnv(['VK_MOBILE_REDIRECT_URIS', 'VK_MOBILE_REDIRECT_URI']))
}

export function getSocialProviderAvailability() {
  return {
    apple: Boolean(getOAuthCredentials('apple')),
    google: Boolean(getOAuthCredentials('google')),
    vk: Boolean(getVkClientId()),
  }
}
