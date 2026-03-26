import { NextRequest, NextResponse } from 'next/server'
import { signOut } from '@/auth'
import { clearSession, getSession } from '@/lib/auth'
import { bumpSessionVersion } from '@/lib/server/auth/session-state'
import { logSecurityEventSafely } from '@/lib/server/security-events'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0, must-revalidate' }

export async function POST(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
    }

    await bumpSessionVersion(session.userId)

    try {
      await signOut({ redirect: false, redirectTo: '/' })
    } catch (error) {
      console.error('NextAuth logout-all signout error:', error)
    }

    await clearSession()
    await logSecurityEventSafely({
      eventType: 'logout_all_devices',
      request,
      userId: session.userId,
    })

    return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS })
  } catch (error) {
    console.error('Logout all devices error:', error)
    return NextResponse.json({ error: 'Failed to log out all devices' }, { status: 500, headers: NO_STORE_HEADERS })
  }
}
