import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import {
  getSettingsValidationErrorMessage,
  privacySettingsUpdatePayloadSchema,
} from '@/lib/server/validation/settings'
import { invalidateFeedCachesForUserAndFollowers, invalidateUserProfileCaches } from '@/lib/server/cache/invalidation'

async function readPrivacyPayload(userId: string) {
  return withDbRetry(async (db) => {
    const [settingsRows, pendingRows] = await Promise.all([
      db`
        SELECT is_private, allow_messages
        FROM users
        WHERE id = ${userId}
        LIMIT 1
      `,
      db`
        SELECT u.id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials
        FROM follows f
        JOIN users u ON u.id = f.follower_id
        WHERE f.following_id = ${userId}
          AND f.status = 'pending'
        ORDER BY f.created_at DESC, u.id DESC
        LIMIT 50
      `,
    ])

    return {
      privateAccount: Boolean(settingsRows[0]?.is_private),
      allowMessages: settingsRows.length === 0 ? true : Boolean(settingsRows[0]?.allow_messages),
      pendingFollowers: pendingRows.map((row) => ({
        id: String(row.id),
        username: String(row.username),
        display_name: String(row.display_name),
        avatar_url: row.avatar_url ? String(row.avatar_url) : null,
        avatar_color: String(row.avatar_color ?? ''),
        avatar_initials: String(row.avatar_initials ?? ''),
      })),
    }
  })
}

export async function GET() {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    return NextResponse.json(await readPrivacyPayload(session.userId))
  } catch (error) {
    console.error('Privacy settings fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch privacy settings' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const payload = await request.json().catch(() => null)
    const parsed = privacySettingsUpdatePayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getSettingsValidationErrorMessage(parsed.error) }, { status: 400 })
    }

    const hasPrivateAccount = Object.prototype.hasOwnProperty.call(parsed.data, 'privateAccount')
    const hasAllowMessages = Object.prototype.hasOwnProperty.call(parsed.data, 'allowMessages')

    await withDbRetry((db) => {
      if (hasPrivateAccount && hasAllowMessages) {
        return db`
          UPDATE users
          SET
            is_private = ${Boolean(parsed.data.privateAccount)},
            allow_messages = ${Boolean(parsed.data.allowMessages)},
            updated_at = NOW()
          WHERE id = ${session.userId}
        `
      }

      if (hasPrivateAccount) {
        return db`
          UPDATE users
          SET
            is_private = ${Boolean(parsed.data.privateAccount)},
            updated_at = NOW()
          WHERE id = ${session.userId}
        `
      }

      return db`
        UPDATE users
        SET
          allow_messages = ${Boolean(parsed.data.allowMessages)},
          updated_at = NOW()
        WHERE id = ${session.userId}
      `
    })

    await invalidateUserProfileCaches({ userIds: [session.userId] })
    await invalidateFeedCachesForUserAndFollowers(session.userId)

    return NextResponse.json(await readPrivacyPayload(session.userId))
  } catch (error) {
    console.error('Privacy settings update error:', error)
    return NextResponse.json({ error: 'Failed to update privacy settings' }, { status: 500 })
  }
}
