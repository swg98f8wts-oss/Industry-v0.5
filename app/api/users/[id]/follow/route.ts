import { after, NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { createNotification, deleteFollowNotification } from '@/lib/notifications'
import { enqueueBackgroundJob } from '@/lib/server/jobs/queue'
import { processImmediateBackgroundJobsSafely } from '@/lib/server/jobs/processor'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id: targetUserId } = await params

    if (session.userId === targetUserId) {
      return NextResponse.json({ error: 'Cannot follow yourself' }, { status: 400 })
    }

    const targetRows = await withDbRetry((db) => db<{ is_private: boolean }[]>`
      SELECT COALESCE(is_private, false) as is_private
      FROM users
      WHERE id = ${targetUserId}
      LIMIT 1
    `)

    if (targetRows.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const isPrivate = Boolean(targetRows[0].is_private)
    const rows = await withDbRetry((db) => db<{ follow_status: 'none' | 'pending' | 'accepted' }[]>`
      WITH existing AS (
        SELECT status
        FROM follows
        WHERE follower_id = ${session.userId}
          AND following_id = ${targetUserId}
        LIMIT 1
      ),
      deleted AS (
        DELETE FROM follows
        WHERE follower_id = ${session.userId}
          AND following_id = ${targetUserId}
          AND EXISTS (SELECT 1 FROM existing)
        RETURNING 1
      ),
      inserted AS (
        INSERT INTO follows (follower_id, following_id, status)
        SELECT
          ${session.userId},
          ${targetUserId},
          CASE WHEN ${isPrivate} THEN 'pending' ELSE 'accepted' END
        WHERE NOT EXISTS (SELECT 1 FROM existing)
        RETURNING status
      )
      SELECT COALESCE(
        (SELECT status FROM inserted LIMIT 1),
        'none'
      ) as follow_status
    `)

    const followStatus = rows[0]?.follow_status ?? 'none'
    const following = followStatus === 'accepted'
    const pending = followStatus === 'pending'

    if (followStatus === 'accepted' || followStatus === 'none') {
      try {
        await withDbRetry(async (db) => {
          if (following) {
            await createNotification(db, {
              recipientUserId: targetUserId,
              actorUserId: session.userId,
              type: 'follow',
            })
            return
          }

          await deleteFollowNotification(db, {
            recipientUserId: targetUserId,
            actorUserId: session.userId,
          })
        })
      } catch (notificationError) {
        console.error('Follow notification error:', notificationError)
      }

      try {
        await enqueueBackgroundJob('follow_side_effects', {
          actorUserId: session.userId,
          targetUserId,
          following,
        })
      } catch (jobError) {
        console.error('Follow side-effect job enqueue error:', jobError)
      }

      after(async () => {
        await processImmediateBackgroundJobsSafely()
      })
    }

    return NextResponse.json({ following, pending, followStatus })
  } catch (error) {
    console.error('Follow error:', error)
    return NextResponse.json({ error: 'Failed to toggle follow' }, { status: 500 })
  }
}
