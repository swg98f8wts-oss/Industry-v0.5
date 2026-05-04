import { after, NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { loadPostAccessContext } from '@/lib/server/communities/service'
import { invalidateFeedCachesForUsers, invalidateGuestForYouFeedCaches, invalidateUserProfileCaches } from '@/lib/server/cache/invalidation'
import { refreshForYouCandidateSets } from '@/lib/server/feed/for-you-pipeline'
import { isUuid } from '@/lib/events/types'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id: postId } = await params
    if (!isUuid(postId)) {
      return NextResponse.json({ error: 'Invalid post id' }, { status: 400 })
    }

    const accessContext = await withDbRetry((db) => loadPostAccessContext(db, session.userId, postId))
    if (!accessContext?.canRead) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    }

    if (accessContext.communityId) {
      return NextResponse.json({ error: 'Community posts cannot be reposted' }, { status: 403 })
    }

    const rows = await withDbRetry((db) => db`
      WITH deleted AS (
        DELETE FROM reposts
        WHERE user_id = ${session.userId} AND post_id = ${postId}
        RETURNING 1
      ),
      inserted AS (
        INSERT INTO reposts (user_id, post_id)
        SELECT ${session.userId}, ${postId}
        WHERE NOT EXISTS (SELECT 1 FROM deleted)
        ON CONFLICT (user_id, post_id) DO NOTHING
        RETURNING 1
      ),
      updated_post AS (
        UPDATE posts
        SET reposts_count = GREATEST(
          COALESCE(reposts_count, 0) + CASE
            WHEN EXISTS (SELECT 1 FROM inserted) THEN 1
            WHEN EXISTS (SELECT 1 FROM deleted) THEN -1
            ELSE 0
          END,
          0
        )
        WHERE id = ${postId}
        RETURNING 1
      )
      SELECT EXISTS (SELECT 1 FROM inserted) as reposted
    `)

    after(async () => {
      try {
        await invalidateFeedCachesForUsers([session.userId])
        await invalidateGuestForYouFeedCaches()
        await invalidateUserProfileCaches({ userIds: [session.userId] })
      } catch (cacheError) {
        console.error('Repost cache invalidation error:', cacheError)
      }

      try {
        await refreshForYouCandidateSets([session.userId, null])
      } catch (feedRefreshError) {
        console.error('Repost feed refresh error:', feedRefreshError)
      }
    })

    return NextResponse.json({ reposted: Boolean(rows[0]?.reposted) })
  } catch (error) {
    console.error('Repost error:', error)
    return NextResponse.json({ error: 'Failed to toggle repost' }, { status: 500 })
  }
}
