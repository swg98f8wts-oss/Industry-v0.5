import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import {
  invalidateFeedCachesForUserAndFollowers,
  invalidateFeedCachesForUsers,
  invalidateUserProfileCaches,
} from '@/lib/server/cache/invalidation'
import {
  refreshForYouCandidateSetForUserAndFollowers,
  refreshForYouCandidateSets,
} from '@/lib/server/feed/for-you-pipeline'
import {
  followRequestDecisionPayloadSchema,
  getSettingsValidationErrorMessage,
} from '@/lib/server/validation/settings'

export async function POST(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const payload = await request.json().catch(() => null)
    const parsed = followRequestDecisionPayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getSettingsValidationErrorMessage(parsed.error) }, { status: 400 })
    }

    const { followerUserId, action } = parsed.data

    const rows = await withDbRetry((db) => {
      if (action === 'approve') {
        return db`
          UPDATE follows
          SET status = 'accepted'
          WHERE follower_id = ${followerUserId}
            AND following_id = ${session.userId}
            AND status = 'pending'
          RETURNING follower_id
        `
      }

      return db`
        DELETE FROM follows
        WHERE follower_id = ${followerUserId}
          AND following_id = ${session.userId}
          AND status = 'pending'
        RETURNING follower_id
      `
    })

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Follow request not found' }, { status: 404 })
    }

    await invalidateUserProfileCaches({ userIds: [session.userId, followerUserId] })
    await invalidateFeedCachesForUsers([session.userId, followerUserId])
    await invalidateFeedCachesForUserAndFollowers(session.userId)
    await refreshForYouCandidateSets([session.userId, followerUserId])
    await refreshForYouCandidateSetForUserAndFollowers(session.userId)

    return NextResponse.json({ success: true, action })
  } catch (error) {
    console.error('Follow request decision error:', error)
    return NextResponse.json({ error: 'Failed to update follow request' }, { status: 500 })
  }
}
