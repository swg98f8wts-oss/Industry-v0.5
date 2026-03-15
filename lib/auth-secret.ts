const DEV_AUTH_SECRET = 'industry-dev-auth-secret'

export function getAuthSecret() {
  const secret = process.env.AUTH_SECRET?.trim()
  if (secret) return secret

  const authUrl = process.env.AUTH_URL?.trim() || process.env.NEXTAUTH_URL?.trim() || ''
  const localAuthUrl = authUrl.length === 0 || /localhost|127\.0\.0\.1/.test(authUrl)
  return localAuthUrl ? DEV_AUTH_SECRET : undefined
}
