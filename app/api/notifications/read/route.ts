import { NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'

export async function POST() {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const rows = await withDbRetry((db) => db`
      WITH marked AS (
        UPDATE notifications
        SET read_at = now()
        WHERE recipient_user_id = ${session.userId}
          AND read_at IS NULL
        RETURNING id
      ),
      updated_user AS (
        UPDATE users
        SET unread_notifications_count = GREATEST(
          COALESCE(unread_notifications_count, 0) - (SELECT COUNT(*) FROM marked),
          0
        )
        WHERE id = ${session.userId}
        RETURNING unread_notifications_count
      )
      SELECT
        (SELECT COUNT(*)::int FROM marked) as marked_count,
        COALESCE((SELECT unread_notifications_count FROM updated_user), 0) as unread_count
    `)

    return NextResponse.json({
      ok: true,
      marked_count: Number(rows[0]?.marked_count ?? 0),
      unread_count: Number(rows[0]?.unread_count ?? 0),
    })
  } catch (error) {
    console.error('Notifications read error:', error)
    return NextResponse.json({ error: 'Failed to mark notifications as read' }, { status: 500 })
  }
}
