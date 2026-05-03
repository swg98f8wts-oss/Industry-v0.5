import { cookies } from 'next/headers'
import crypto from 'node:crypto'
import { auth } from '@/auth'
import { getAuthSecret, getAuthUrl } from '@/lib/server/auth/env'
import { getSessionVersion } from '@/lib/server/auth/session-state'

const SESSION_COOKIE = '__Host-session_token'
const LEGACY_SESSION_COOKIE = 'session_token'
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30
const AUTH_COOKIE_NAMES = [
  'authjs.session-token',
  '__Secure-authjs.session-token',
  'next-auth.session-token',
  '__Secure-next-auth.session-token',
  'authjs.csrf-token',
  '__Secure-authjs.csrf-token',
  'next-auth.csrf-token',
  '__Secure-next-auth.csrf-token',
  'authjs.callback-url',
  '__Secure-authjs.callback-url',
  'next-auth.callback-url',
  '__Secure-next-auth.callback-url',
  'authjs.pkce.code_verifier',
  '__Secure-authjs.pkce.code_verifier',
  'next-auth.pkce.code_verifier',
  '__Secure-next-auth.pkce.code_verifier',
  'authjs.state',
  '__Secure-authjs.state',
  'next-auth.state',
  '__Secure-next-auth.state',
  'authjs.nonce',
  '__Secure-authjs.nonce',
  'next-auth.nonce',
  '__Secure-next-auth.nonce',
]

function signSessionPayload(payload: string, secret: string) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url')
}

function encodeSessionToken(userId: string, sessionVersion: number, secret: string) {
  const payload = Buffer.from(JSON.stringify({
    userId,
    sessionVersion,
    exp: Date.now() + SESSION_TTL_SECONDS * 1000,
  })).toString('base64url')

  return `${payload}.${signSessionPayload(payload, secret)}`
}

function decodeSessionToken(token: string, secret: string) {
  const [payload, signature, ...rest] = token.split('.')
  if (!payload || !signature || rest.length > 0) return null

  const expected = signSessionPayload(payload, secret)
  const signatureBuffer = Buffer.from(signature)
  const expectedBuffer = Buffer.from(expected)
  if (signatureBuffer.length !== expectedBuffer.length) return null
  if (!crypto.timingSafeEqual(signatureBuffer, expectedBuffer)) return null

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      userId?: string
      sessionVersion?: number
      exp?: number
    }

    if (!decoded.userId || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null
    }

    return {
      userId: decoded.userId,
      sessionVersion: typeof decoded.sessionVersion === 'number' ? decoded.sessionVersion : 0,
    }
  } catch {
    return null
  }
}

function shouldUseSecureCookies() {
  if (process.env.NODE_ENV === 'production') {
    return true
  }

  const authUrl = getAuthUrl()
  const isLocalHost = authUrl.length === 0 || /localhost|127\.0\.0\.1/.test(authUrl)
  return !isLocalHost
}

function getSessionCookieName() {
  return shouldUseSecureCookies() ? SESSION_COOKIE : LEGACY_SESSION_COOKIE
}

function readSessionToken(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  const sessionToken = cookieStore.get(getSessionCookieName())?.value
  if (sessionToken) {
    return sessionToken
  }

  if (!shouldUseSecureCookies()) {
    return cookieStore.get(LEGACY_SESSION_COOKIE)?.value
  }

  return undefined
}

export async function getSession(): Promise<{ userId: string } | null> {
  const cookieStore = await cookies()
  const sessionToken = readSessionToken(cookieStore)
  const secret = getAuthSecret()

  if (sessionToken && secret) {
    const decodedSession = decodeSessionToken(sessionToken, secret)
    if (decodedSession) {
      const currentSessionVersion = await getSessionVersion(decodedSession.userId)
      if (currentSessionVersion !== null && currentSessionVersion === decodedSession.sessionVersion) {
        return { userId: decodedSession.userId }
      }
    }
  }

  const hasNextAuthCookie = AUTH_COOKIE_NAMES.some((name) => cookieStore.has(name))
  if (!hasNextAuthCookie) {
    return null
  }

  try {
    const nextAuthSession = await auth()
    const nextAuthUserId = nextAuthSession?.user?.id
    if (nextAuthUserId) {
      const currentSessionVersion = await getSessionVersion(nextAuthUserId)
      const tokenSessionVersion = Number((nextAuthSession.user as typeof nextAuthSession.user & {
        sessionVersion?: number
      })?.sessionVersion ?? 0)

      if (currentSessionVersion === null || currentSessionVersion !== tokenSessionVersion) {
        return null
      }

      return { userId: nextAuthUserId }
    }
  } catch {
    return null
  }

  return null
}

export async function getSignedSession(): Promise<{ userId: string } | null> {
  const cookieStore = await cookies()
  const sessionToken = readSessionToken(cookieStore)
  const secret = getAuthSecret()

  if (!sessionToken || !secret) {
    return null
  }

  const decodedSession = decodeSessionToken(sessionToken, secret)
  if (!decodedSession) {
    return null
  }

  const currentSessionVersion = await getSessionVersion(decodedSession.userId)
  if (currentSessionVersion === null || currentSessionVersion !== decodedSession.sessionVersion) {
    return null
  }

  return { userId: decodedSession.userId }
}

export async function setSession(userId: string, options?: { sessionVersion?: number }) {
  const cookieStore = await cookies()
  const secret = getAuthSecret()
  if (!secret) {
    throw new Error('Missing AUTH_SECRET')
  }

  const sessionVersion = options?.sessionVersion ?? await getSessionVersion(userId)
  if (sessionVersion === null) {
    throw new Error('User not found')
  }

  cookieStore.set(getSessionCookieName(), encodeSessionToken(userId, sessionVersion, secret), {
    httpOnly: true,
    secure: shouldUseSecureCookies(),
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  })

  if (getSessionCookieName() !== LEGACY_SESSION_COOKIE) {
    cookieStore.set(LEGACY_SESSION_COOKIE, '', {
      expires: new Date(0),
      maxAge: 0,
      path: '/',
      sameSite: 'lax',
      secure: shouldUseSecureCookies(),
    })
  }
}

export async function clearSession() {
  const cookieStore = await cookies()

  const expireCookie = (name: string) => {
    cookieStore.set(name, '', {
      expires: new Date(0),
      maxAge: 0,
      path: '/',
      sameSite: 'lax',
      secure: name.startsWith('__Secure-') || shouldUseSecureCookies(),
    })
  }

  expireCookie(SESSION_COOKIE)
  expireCookie(LEGACY_SESSION_COOKIE)
  AUTH_COOKIE_NAMES.forEach(expireCookie)
}
