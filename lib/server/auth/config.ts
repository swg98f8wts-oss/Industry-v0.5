import type { NextAuthConfig, Session } from 'next-auth'
import type { JWT } from 'next-auth/jwt'
import Apple from 'next-auth/providers/apple'
import Credentials from 'next-auth/providers/credentials'
import Google from 'next-auth/providers/google'
import VK from 'next-auth/providers/vk'
import bcrypt from 'bcryptjs'
import { withDbRetry } from '@/lib/server/db'
import { getAuthProvider, getAuthSecret, getOAuthCredentials } from '@/lib/server/auth/env'
import { ensureOAuthUser, type OAuthProfile, type OAuthUser } from '@/lib/server/auth/oauth-users'
import { normalizeEmail } from '@/lib/server/validation/common'

const pickString = (value: unknown) => (typeof value === 'string' && value.trim().length > 0 ? value : undefined)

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
