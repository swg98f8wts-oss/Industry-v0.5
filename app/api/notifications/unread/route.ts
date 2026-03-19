import { NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { toInt } from '@/lib/normalize'

export async function GET() {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ unread_count: 0 })
    }

    const rows = await withDbRetry((db) => db`
      SELECT COALESCE(unread_notifications_count, 0) as unread_count
      FROM users
      WHERE id = ${session.userId}
    `)

    return NextResponse.json({ unread_count: toInt(rows[0]?.unread_count) })
  } catch (error) {
    console.error('Unread notifications fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch unread notifications' }, { status: 500 })
  }
}
