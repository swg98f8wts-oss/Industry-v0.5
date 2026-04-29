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
    const token = normalizeExpoPushToken(
      typeof payload?.token === 'string' ? payload.token : null,
    )

    if (!token) {
      return NextResponse.json({ ok: true, success: true })
    }

    await withDbRetry((db) => db`
      UPDATE users
      SET push_token = null,
          updated_at = NOW()
      WHERE id = ${session.userId}
        AND push_token = ${token}
    `)

    return NextResponse.json({ ok: true, success: true })
  } catch (error) {
    console.error('Push token unregister error:', error)
    return NextResponse.json({ error: 'Failed to unregister push token' }, { status: 500 })
  }
}
