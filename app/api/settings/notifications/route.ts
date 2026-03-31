import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { toBool } from '@/lib/normalize'
import {
  getSettingsValidationErrorMessage,
  notificationModeUpdatePayloadSchema,
  notificationWatchlistUpdatePayloadSchema,
} from '@/lib/server/validation/settings'
type Db = Parameters<Parameters<typeof withDbRetry>[0]>[0]

async function readNotificationSettingsPayload(db: Db, userId: string) {
  const [settingsRows, accountsRows] = await Promise.all([
    db`
      SELECT COALESCE(mode, 'enabled') as mode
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
        AND f.status = 'accepted'
      ORDER BY u.display_name ASC, u.username ASC
    `,
  ])

  return {
    mode: (settingsRows[0]?.mode as string | undefined) || 'enabled',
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

    const payload = await request.json().catch(() => null)
    const hasModeField =
      typeof payload === 'object' && payload !== null && Object.prototype.hasOwnProperty.call(payload, 'mode')
    const hasWatchlistFields =
      typeof payload === 'object'
      && payload !== null
      && (
        Object.prototype.hasOwnProperty.call(payload, 'targetUserId')
        || Object.prototype.hasOwnProperty.call(payload, 'enabled')
      )

    if (hasModeField) {
      const modeParsed = notificationModeUpdatePayloadSchema.safeParse(payload)
      if (!modeParsed.success) {
        return NextResponse.json({ error: getSettingsValidationErrorMessage(modeParsed.error) }, { status: 400 })
      }

      await withDbRetry((db) => db`
        INSERT INTO notification_settings (user_id, mode, updated_at)
        VALUES (${session.userId}, ${modeParsed.data.mode}, NOW())
        ON CONFLICT (user_id)
        DO UPDATE SET mode = EXCLUDED.mode, updated_at = NOW()
      `)

      const responsePayload = await withDbRetry((db) => readNotificationSettingsPayload(db, session.userId))
      return NextResponse.json({ success: true, ...responsePayload })
    }

    if (!hasWatchlistFields) {
      return NextResponse.json({ error: 'Invalid notification settings payload' }, { status: 400 })
    }

    const accountParsed = notificationWatchlistUpdatePayloadSchema.safeParse(payload)
    if (!accountParsed.success) {
      return NextResponse.json({ error: getSettingsValidationErrorMessage(accountParsed.error) }, { status: 400 })
    }
    const { targetUserId, enabled } = accountParsed.data

    const followRows = await withDbRetry((db) => db`
      SELECT 1
      FROM follows
      WHERE follower_id = ${session.userId}
        AND following_id = ${targetUserId}
        AND status = 'accepted'
      LIMIT 1
    `)

    if (followRows.length === 0) {
      return NextResponse.json({ error: 'You can only configure followed accounts' }, { status: 400 })
    }

    if (enabled) {
      await withDbRetry((db) => db`
        INSERT INTO notification_watchlist (user_id, target_user_id)
        VALUES (${session.userId}, ${targetUserId})
        ON CONFLICT (user_id, target_user_id) DO NOTHING
      `)
    } else {
      await withDbRetry((db) => db`
        DELETE FROM notification_watchlist
        WHERE user_id = ${session.userId} AND target_user_id = ${targetUserId}
      `)
    }

    const responsePayload = await withDbRetry((db) => readNotificationSettingsPayload(db, session.userId))
    return NextResponse.json({ success: true, ...responsePayload })
  } catch (error) {
    console.error('Notifications settings update error:', error)
    return NextResponse.json({ error: 'Failed to update notification settings' }, { status: 500 })
  }
}
