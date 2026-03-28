import type { NextAuthConfig, Session } from 'next-auth'
import type { JWT } from 'next-auth/jwt'
import Google from 'next-auth/providers/google'
import Apple from 'next-auth/providers/apple'
import VK from 'next-auth/providers/vk'
import Credentials from 'next-auth/providers/credentials'
import bcrypt from 'bcryptjs'
import { withDbRetry } from '@/lib/server/db'
import { getAuthProvider, getAuthSecret, getOAuthCredentials } from '@/lib/server/auth/env'
import { normalizeEmail } from '@/lib/server/validation/common'

type OAuthProfile = Record<string, unknown>
type OAuthUser = {
  id?: string | null
  name?: string | null
  email?: string | null
}

const avatarColors = ['#64d8cb', '#e8a87c', '#7eb8f7', '#b5a7f5', '#f7c59f', '#ff7e7e', '#a8e6cf']

const pickString = (value: unknown) => (typeof value === 'string' && value.trim().length > 0 ? value : undefined)

const humanizeHandle = (value: string) =>
  value
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')

const buildDisplayName = (profile: OAuthProfile, fallback: string, user?: OAuthUser) => {
  const name = pickString(profile.name)
  if (name) return name

  const userName = pickString(user?.name)
  if (userName) return userName

  const firstName = pickString(profile.given_name) || pickString(profile.first_name)
  const lastName = pickString(profile.family_name) || pickString(profile.last_name)
  const combined = [firstName, lastName].filter(Boolean).join(' ').trim()

  return combined || fallback
}

const buildEmail = (profile: OAuthProfile, user?: OAuthUser) => {
  const email = pickString(profile.email) || pickString(user?.email)
  return email ? normalizeEmail(email) : undefined
}

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20)

async function ensureUniqueUsername(base: string) {
  let candidate = base
  let suffix = 0

  while (true) {
    const rows = await withDbRetry((db) => db`SELECT id FROM users WHERE username = ${candidate}`)
    if (rows.length === 0) {
      return candidate
    }

    suffix += 1
    candidate = `${base}${suffix}`
  }
}

function buildInitials(name: string) {
  const parts = name.split(' ').filter(Boolean)
  if (parts.length === 0) return 'U'
  return parts.map((word) => word[0]).join('').toUpperCase().slice(0, 2)
}

async function ensureOAuthUser(
  provider: string,
  providerAccountId: string,
  profile: OAuthProfile,
  user?: OAuthUser,
) {
  const linked = await withDbRetry((db) => db`
    SELECT user_id FROM oauth_accounts
    WHERE provider = ${provider} AND provider_account_id = ${providerAccountId}
  `)

  if (linked.length > 0) {
    return linked[0].user_id as string
  }

  const email = buildEmail(profile, user)
  let userId: string | null = null

  if (email) {
    const existing = await withDbRetry((db) => db`
      SELECT id
      FROM users
      WHERE lower(email) = ${email}
    `)
    if (existing.length > 0) {
      userId = existing[0].id as string
    }
  }

  if (!userId) {
    const emailHandle = email?.split('@')[0] || ''
    const fallbackName = humanizeHandle(emailHandle) || provider.charAt(0).toUpperCase() + provider.slice(1)
    const baseName = buildDisplayName(profile, fallbackName, user)
    const baseUsername = slugify(baseName) || slugify(emailHandle) || `user${providerAccountId.slice(0, 6)}`
    const username = await ensureUniqueUsername(baseUsername)
    const displayName = baseName || username
    const passwordHash = await bcrypt.hash(`${provider}:${providerAccountId}:${Date.now()}`, 12)
    const avatarInitials = buildInitials(displayName)
    const avatarColor = avatarColors[Math.floor(Math.random() * avatarColors.length)]
    const emailValue = email ?? `${provider}_${providerAccountId}@oauth.local`

    const rows = await withDbRetry((db) => db`
      INSERT INTO users (username, display_name, email, password_hash, email_verified_at, avatar_initials, avatar_color)
      VALUES (${username}, ${displayName}, ${emailValue}, ${passwordHash}, NOW(), ${avatarInitials}, ${avatarColor})
      RETURNING id
    `)
    userId = rows[0].id as string
  }

  await withDbRetry((db) => db`
    INSERT INTO oauth_accounts (user_id, provider, provider_account_id)
    VALUES (${userId}, ${provider}, ${providerAccountId})
    ON CONFLICT (provider, provider_account_id) DO NOTHING
  `)

  return userId
}

function buildCredentialsProvider() {
  return Credentials({
    name: 'credentials',
    credentials: {
      email: { label: 'Email', type: 'text' },
      password: { label: 'Password', type: 'password' },
    },
    async authorize(credentials) {
      const rawEmail = pickString(credentials?.email)
      const password = pickString(credentials?.password)
      if (!rawEmail || !password) return null

      const email = normalizeEmail(rawEmail)

      const rows = await withDbRetry((db) => db`
        SELECT id, email, display_name, password_hash, session_version, email_verified_at
        FROM users
        WHERE lower(email) = ${email}
      `)
      if (rows.length === 0) return null

      const user = rows[0] as {
        id: string
        email: string
        display_name: string
        password_hash: string
        session_version: number
        email_verified_at: string | null
      }
      const valid = await bcrypt.compare(password, user.password_hash)
      if (!valid || !user.email_verified_at) return null

      return {
        id: user.id,
        email: user.email,
        name: user.display_name,
        sessionVersion: Number(user.session_version ?? 0),
      }
    },
  })
}

function buildOAuthProviders() {
  const googleCredentials = getOAuthCredentials('google')
  const appleCredentials = getOAuthCredentials('apple')
  const vkCredentials = getOAuthCredentials('vk')

  return [
    buildCredentialsProvider(),
    ...(googleCredentials ? [Google(googleCredentials)] : []),
    ...(appleCredentials ? [Apple(appleCredentials)] : []),
    ...(vkCredentials ? [VK(vkCredentials)] : []),
  ]
}

async function handleJwtCallback({
  token,
  account,
  profile,
  user,
}: {
  token: JWT
  account?: {
    provider?: string
    providerAccountId?: string
  } | null
  profile?: OAuthProfile
  user?: OAuthUser
}) {
  if (user?.id) {
    token.uid = user.id
    const sessionVersion = 'sessionVersion' in user ? Number(user.sessionVersion ?? 0) : 0
    token.sessionVersion = Number.isFinite(sessionVersion) ? sessionVersion : 0
  }

  if (account?.provider && account.providerAccountId) {
    const userId = await ensureOAuthUser(
      account.provider,
      account.providerAccountId,
      profile ?? {},
      user,
    )
    token.uid = userId
    const rows = await withDbRetry((db) => db`
      SELECT session_version
      FROM users
      WHERE id = ${userId}
      LIMIT 1
    `)
    token.sessionVersion = Number(rows[0]?.session_version ?? 0)
  }

  return token
}

function handleSessionCallback({
  session,
  token,
}: {
  session: Session
  token: JWT
}) {
  if (session.user && token?.uid) {
    session.user.id = token.uid as string
    ;(session.user as typeof session.user & { sessionVersion?: number }).sessionVersion = Number(token.sessionVersion ?? 0)
  }

  return session
}

export function buildAuthConfig(): NextAuthConfig {
  if (getAuthProvider() !== 'authjs') {
    throw new Error('Unsupported AUTH_PROVIDER')
  }

  return {
    providers: buildOAuthProviders(),
    session: { strategy: 'jwt' as const },
    secret: getAuthSecret(),
    callbacks: {
      jwt: handleJwtCallback,
      session: handleSessionCallback,
    },
    pages: {
      signIn: '/',
    },
  }
}
