import { NextResponse } from 'next/server'
import { signOut } from '@/auth'
import { clearSession } from '@/lib/auth'

export async function POST() {
  try {
    try {
      await signOut({ redirect: false, redirectTo: '/' })
    } catch (error) {
      console.error('NextAuth logout error:', error)
    }

    await clearSession()
    return NextResponse.json(
      { success: true },
      { headers: { 'Cache-Control': 'no-store, max-age=0, must-revalidate' } },
    )
  } catch (error) {
    console.error('Logout error:', error)
    return NextResponse.json({ error: 'Logout failed' }, { status: 500 })
  }
}
