import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { normalizeExpoPushToken } from '@/lib/push'

export async function POST(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const payload = await request.json().catch(() => null) as { token?: unknown } | null
    if (typeof payload?.token !== 'string') {
      return NextResponse.json({ error: 'Invalid token' }, { status: 400 })
    }

    const token = normalizeExpoPushToken(payload.token)
    if (!token) {
      return NextResponse.json({ success: true })
    }

    await withDbRetry((db) => db`
      UPDATE users
      SET push_token = ${token},
          updated_at = NOW()
      WHERE id = ${session.userId}
    `)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Push token register error:', error)
    return NextResponse.json({ error: 'Failed to register push token' }, { status: 500 })
  }
}
