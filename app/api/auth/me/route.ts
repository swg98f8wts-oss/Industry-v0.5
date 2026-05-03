import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { getSignedSession } from '@/lib/server/auth/session'
import { getAuthUrl } from '@/lib/server/auth/env'
import { loadCachedPrivateProfile } from '@/lib/server/profile'
import { readBooleanEnv } from '@/lib/server/env'
import type { User } from '@/lib/types'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0, must-revalidate' }

function shouldUseLocalAuthFallback() {
  if (process.env.NODE_ENV === 'production') {
    return false
  }

  const authUrl = getAuthUrl()
  const isLocalAuthUrl = authUrl.length === 0 || /localhost|127\.0\.0\.1/.test(authUrl)
  return readBooleanEnv('AUTH_ME_DB_FALLBACK_ENABLED', isLocalAuthUrl)
}

function isDbConnectionError(error: unknown) {
  if (!(error instanceof Error)) {
    return false
  }

  const record = error as Error & {
    code?: unknown
    errno?: unknown
    address?: unknown
  }
  const text = [
    error.message,
    record.code,
    record.errno,
    record.address,
  ].filter(Boolean).join(' ')

  return [
    'CONNECT_TIMEOUT',
    'ETIMEDOUT',
    'ECONNRESET',
    'ECONNREFUSED',
    'Connection terminated',
    'CONNECTION_CLOSED',
  ].some((token) => text.includes(token))
}

function buildFallbackUser(userId: string): User {
  const suffix = userId.slice(0, 8)

  return {
    id: userId,
    username: `user-${suffix}`,
    display_name: 'Industry user',
    email: '',
    bio: '',
    location: '',
    avatar_url: null,
    avatar_color: '#1d9bf0',
    avatar_initials: 'IU',
    banner_url: null,
    created_at: new Date().toISOString(),
    following_count: 0,
    followers_count: 0,
    posts_count: 0,
    is_private: false,
    allow_messages: true,
  }
}

export async function GET() {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ user: null }, { headers: NO_STORE_HEADERS })
    }

    const user = await loadCachedPrivateProfile(session.userId)
    if (!user) {
      return NextResponse.json({ user: null }, { headers: NO_STORE_HEADERS })
    }

    return NextResponse.json({ user }, { headers: NO_STORE_HEADERS })
  } catch (error) {
    console.error('Auth me error:', error)
    if (shouldUseLocalAuthFallback() && isDbConnectionError(error)) {
      const signedSession = await getSignedSession()
      if (signedSession?.userId) {
        return NextResponse.json({
          user: buildFallbackUser(signedSession.userId),
          degraded: true,
        }, { headers: NO_STORE_HEADERS })
      }

      return NextResponse.json({ user: null, degraded: true }, { headers: NO_STORE_HEADERS })
    }

    return NextResponse.json({ error: 'Failed to get user' }, { status: 500, headers: NO_STORE_HEADERS })
  }
}
