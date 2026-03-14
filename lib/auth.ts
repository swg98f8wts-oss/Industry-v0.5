import { cookies } from 'next/headers'
import { sql } from './db'
import { auth } from '@/auth'

export async function getSession(): Promise<{ userId: string } | null> {
  const cookieStore = await cookies()
  const sessionToken = cookieStore.get('session_token')?.value
  if (sessionToken) {
    const rows = await sql`
      SELECT id FROM users WHERE id = ${sessionToken}
    `
    if (rows.length > 0) return { userId: rows[0].id }
  }

  const nextAuthSession = await auth()
  const nextAuthUserId = nextAuthSession?.user?.id
  if (nextAuthUserId) return { userId: nextAuthUserId }

  return null
}

export async function setSession(userId: string) {
  const cookieStore = await cookies()
  cookieStore.set('session_token', userId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30, // 30 days
  })
}

export async function clearSession() {
  const cookieStore = await cookies()
  cookieStore.delete('session_token')
  const authCookies = [
    'authjs.session-token',
    '__Secure-authjs.session-token',
    'next-auth.session-token',
    '__Secure-next-auth.session-token',
    'authjs.csrf-token',
    '__Secure-authjs.csrf-token',
    'next-auth.csrf-token',
    '__Secure-next-auth.csrf-token',
  ]
  authCookies.forEach((name) => cookieStore.delete(name))
}
