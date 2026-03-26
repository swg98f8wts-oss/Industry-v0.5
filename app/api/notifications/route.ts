import { NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { toInt } from '@/lib/normalize'
import { readUnreadNotificationCount } from '@/lib/notifications'

export async function GET() {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ notifications: [], unread_count: 0 })
    }

    const rows = await withDbRetry((db) => db`
      SELECT n.id, n.type, n.post_id, n.comment_id, n.created_at, n.read_at,
             a.id as actor_id, a.username as actor_username, a.display_name as actor_display_name,
             a.avatar_url as actor_avatar_url, a.avatar_color as actor_avatar_color, a.avatar_initials as actor_avatar_initials,
             p.content as post_content,
             c.content as comment_content
      FROM notifications n
      JOIN users a ON a.id = n.actor_user_id
      LEFT JOIN posts p ON p.id = n.post_id
      LEFT JOIN comments c ON c.id = n.comment_id
      WHERE n.recipient_user_id = ${session.userId}
      ORDER BY n.created_at DESC
      LIMIT 60
    `)

    const unreadCount = await withDbRetry((db) => readUnreadNotificationCount(db, session.userId, { reconcile: true }))

    return NextResponse.json({
      notifications: rows.map((row) => ({
        id: String(row.id),
        type: String(row.type),
        post_id: (row.post_id as string | null) ?? null,
        comment_id: (row.comment_id as string | null) ?? null,
        created_at: String(row.created_at),
        read_at: (row.read_at as string | null) ?? null,
        actor: String(row.type).startsWith('security_')
          ? {
              id: 'security',
              username: 'security',
              display_name: 'Industry Security',
              avatar_url: null,
              avatar_color: '#111827',
              avatar_initials: 'IS',
            }
          : {
              id: String(row.actor_id),
              username: String(row.actor_username),
              display_name: String(row.actor_display_name),
              avatar_url: (row.actor_avatar_url as string | null) ?? null,
              avatar_color: String(row.actor_avatar_color ?? ''),
              avatar_initials: String(row.actor_avatar_initials ?? ''),
            },
        post_preview: (row.post_content as string | null) ?? null,
        comment_preview: (row.comment_content as string | null) ?? null,
      })),
      unread_count: unreadCount,
    })
  } catch (error) {
    console.error('Notifications fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch notifications' }, { status: 500 })
  }
}

export async function DELETE() {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const rows = await withDbRetry((db) => db`
      WITH deleted AS (
        DELETE FROM notifications
        WHERE recipient_user_id = ${session.userId}
        RETURNING read_at
      ),
      updated_user AS (
        UPDATE users
        SET unread_notifications_count = GREATEST(
          COALESCE(unread_notifications_count, 0) - (SELECT COUNT(*) FROM deleted WHERE read_at IS NULL),
          0
        )
        WHERE id = ${session.userId}
        RETURNING unread_notifications_count
      )
      SELECT
        (SELECT COUNT(*)::int FROM deleted) as deleted_count,
        COALESCE((SELECT unread_notifications_count FROM updated_user), 0) as unread_count
    `)

    return NextResponse.json({
      ok: true,
      deleted_count: toInt(rows[0]?.deleted_count),
      unread_count: toInt(rows[0]?.unread_count),
    })
  } catch (error) {
    console.error('Notifications clear error:', error)
    return NextResponse.json({ error: 'Failed to clear notifications' }, { status: 500 })
  }
}
