import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { loadCachedPrivateProfile } from '@/lib/server/profile'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0, must-revalidate' }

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
    return NextResponse.json({ error: 'Failed to get user' }, { status: 500, headers: NO_STORE_HEADERS })
  }
}
