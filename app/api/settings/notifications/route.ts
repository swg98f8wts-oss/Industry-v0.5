import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { toBool } from '@/lib/normalize'

const VALID_MODES = new Set(['off', 'all', 'selected'])
type Db = Parameters<Parameters<typeof withDbRetry>[0]>[0]

async function readNotificationSettingsPayload(db: Db, userId: string) {
  const [settingsRows, accountsRows] = await Promise.all([
    db`
      SELECT mode
      FROM notification_settings
      WHERE user_id = ${userId}
    `,
    db`
      SELECT u.id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials,
             (nw.target_user_id IS NOT NULL) as enabled
      FROM follows f
      JOIN users u ON u.id = f.following_id
      LEFT JOIN notification_watchlist nw
        ON nw.user_id = ${userId} AND nw.target_user_id = u.id
      WHERE f.follower_id = ${userId}
      ORDER BY u.display_name ASC, u.username ASC
    `,
  ])

  return {
    mode: (settingsRows[0]?.mode as string | undefined) || 'all',
    accounts: accountsRows.map((account) => ({
      ...account,
      enabled: toBool(account.enabled),
    })),
  }
}

export async function GET() {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const payload = await withDbRetry((db) => readNotificationSettingsPayload(db, session.userId))
    return NextResponse.json(payload)
  } catch (error) {
    console.error('Notifications settings fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch notification settings' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { mode, targetUserId, enabled } = await request.json()

    if (typeof mode === 'string') {
      if (!VALID_MODES.has(mode)) {
        return NextResponse.json({ error: 'Invalid notification mode' }, { status: 400 })
      }

      await withDbRetry((db) => db.unsafe(
        'INSERT INTO notification_settings (user_id, mode, updated_at) VALUES ($1, $2, NOW()) ON CONFLICT (user_id) DO UPDATE SET mode = EXCLUDED.mode, updated_at = NOW()',
        [session.userId, mode],
      ))

      const payload = await withDbRetry((db) => readNotificationSettingsPayload(db, session.userId))
      return NextResponse.json({ success: true, ...payload })
    }

    if (typeof targetUserId !== 'string' || typeof enabled !== 'boolean') {
      return NextResponse.json({ error: 'Invalid notification account payload' }, { status: 400 })
    }

    const followRows = await withDbRetry((db) => db`
      SELECT 1
      FROM follows
      WHERE follower_id = ${session.userId} AND following_id = ${targetUserId}
      LIMIT 1
    `)

    if (followRows.length === 0) {
      return NextResponse.json({ error: 'You can only configure followed accounts' }, { status: 400 })
    }

    if (enabled) {
      await withDbRetry((db) => db.unsafe(
        'INSERT INTO notification_watchlist (user_id, target_user_id) VALUES ($1, $2) ON CONFLICT (user_id, target_user_id) DO NOTHING',
        [session.userId, targetUserId],
      ))
    } else {
      await withDbRetry((db) => db.unsafe(
        'DELETE FROM notification_watchlist WHERE user_id = $1 AND target_user_id = $2',
        [session.userId, targetUserId],
      ))
    }

    const payload = await withDbRetry((db) => readNotificationSettingsPayload(db, session.userId))
    return NextResponse.json({ success: true, ...payload })
  } catch (error) {
    console.error('Notifications settings update error:', error)
    return NextResponse.json({ error: 'Failed to update notification settings' }, { status: 500 })
  }
}
