import { cookies } from 'next/headers'
import { sql } from './db'

export async function getSession(): Promise<{ userId: string } | null> {
  const cookieStore = await cookies()
  const sessionToken = cookieStore.get('session_token')?.value
  if (!sessionToken) return null

  const rows = await sql`
    SELECT id FROM users WHERE id = ${sessionToken}
  `
  if (rows.length === 0) return null
  return { userId: rows[0].id }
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
}
