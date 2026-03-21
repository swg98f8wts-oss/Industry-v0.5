import { NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { readUnreadNotificationCount } from '@/lib/notifications'

export async function GET() {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ unread_count: 0 })
    }

    const unreadCount = await withDbRetry((db) => readUnreadNotificationCount(db, session.userId, { reconcile: true }))

    return NextResponse.json({ unread_count: unreadCount })
  } catch (error) {
    console.error('Unread notifications fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch unread notifications' }, { status: 500 })
  }
}
