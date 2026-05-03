import { after, NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { createNotification, deleteLikeNotification } from '@/lib/notifications'
import { loadPostAccessContext } from '@/lib/server/communities/service'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { enqueueBackgroundJob } from '@/lib/server/jobs/queue'
import { processImmediateBackgroundJobsSafely } from '@/lib/server/jobs/processor'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { isUuid } from '@/lib/events/types'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const rateLimit = await enforceRateLimit({
      request,
      userId: session.userId,
      policy: {
        scope: 'post_like',
        ...getRateLimitPolicies().toggleLike,
      },
    })
    if (rateLimit && !rateLimit.allowed) {
      return createRateLimitResponse(rateLimit, 'Too many like actions')
    }
    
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
        DELETE FROM likes
        WHERE user_id = ${session.userId} AND post_id = ${postId}
        RETURNING 1
      ),
      inserted AS (
        INSERT INTO likes (user_id, post_id)
        SELECT ${session.userId}, ${postId}
        WHERE NOT EXISTS (SELECT 1 FROM deleted)
        ON CONFLICT (user_id, post_id) DO NOTHING
        RETURNING 1
      ),
      post_owner AS (
        SELECT user_id
        FROM posts
        WHERE id = ${postId}
      ),
      updated_post AS (
        UPDATE posts
        SET likes_count = GREATEST(
          COALESCE(likes_count, 0) + CASE
            WHEN EXISTS (SELECT 1 FROM inserted) THEN 1
            WHEN EXISTS (SELECT 1 FROM deleted) THEN -1
            ELSE 0
          END,
          0
        )
        WHERE id = ${postId}
        RETURNING 1
      )
      SELECT EXISTS (SELECT 1 FROM inserted) as liked,
             (SELECT user_id FROM post_owner) as post_owner_id
    `)

    const liked = Boolean(rows[0]?.liked)
    const postOwnerId = rows[0]?.post_owner_id as string | null

    if (postOwnerId && postOwnerId !== session.userId) {
      try {
        await withDbRetry(async (db) => {
          if (liked) {
            await createNotification(db, {
              recipientUserId: postOwnerId,
              actorUserId: session.userId,
              type: 'like',
              postId,
            })
            return
          }

          await deleteLikeNotification(db, {
            recipientUserId: postOwnerId,
            actorUserId: session.userId,
            postId,
          })
        })
      } catch (notificationError) {
        console.error('Like notification error:', notificationError)
      }
    }

    try {
      await enqueueBackgroundJob('post_like_side_effects', {
        actorUserId: session.userId,
        postId,
        postOwnerId,
        liked,
      })
    } catch (jobError) {
      console.error('Like side-effect job enqueue error:', jobError)
    }

    after(async () => {
      await processImmediateBackgroundJobsSafely()
    })

    return NextResponse.json({ liked })
  } catch (error) {
    console.error('Like error:', error)
    return NextResponse.json({ error: 'Failed to toggle like' }, { status: 500 })
  }
}
