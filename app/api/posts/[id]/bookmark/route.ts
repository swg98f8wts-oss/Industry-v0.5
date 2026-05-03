import { after, NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { loadPostAccessContext } from '@/lib/server/communities/service'
import { invalidateFeedCachesForUsers, invalidateGuestForYouFeedCaches } from '@/lib/server/cache/invalidation'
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

    const rows = await withDbRetry((db) => db`
      WITH deleted AS (
        DELETE FROM bookmarks
        WHERE user_id = ${session.userId} AND post_id = ${postId}
        RETURNING 1
      ),
      inserted AS (
        INSERT INTO bookmarks (user_id, post_id)
        SELECT ${session.userId}, ${postId}
        WHERE NOT EXISTS (SELECT 1 FROM deleted)
        ON CONFLICT (user_id, post_id) DO NOTHING
        RETURNING 1
      ),
      updated_post AS (
        UPDATE posts
        SET bookmarks_count = GREATEST(
          COALESCE(bookmarks_count, 0) + CASE
            WHEN EXISTS (SELECT 1 FROM inserted) THEN 1
            WHEN EXISTS (SELECT 1 FROM deleted) THEN -1
            ELSE 0
          END,
          0
        )
        WHERE id = ${postId}
        RETURNING 1
      )
      SELECT EXISTS (SELECT 1 FROM inserted) as bookmarked
    `)

    after(async () => {
      if (accessContext.communityId) {
        return
      }

      try {
        await invalidateFeedCachesForUsers([session.userId])
        await invalidateGuestForYouFeedCaches()
      } catch (cacheError) {
        console.error('Bookmark cache invalidation error:', cacheError)
      }

      try {
        await refreshForYouCandidateSets([session.userId, null])
      } catch (feedRefreshError) {
        console.error('Bookmark feed refresh error:', feedRefreshError)
      }
    })

    return NextResponse.json({ bookmarked: Boolean(rows[0]?.bookmarked) })
  } catch (error) {
    console.error('Bookmark error:', error)
    return NextResponse.json({ error: 'Failed to toggle bookmark' }, { status: 500 })
  }
}
