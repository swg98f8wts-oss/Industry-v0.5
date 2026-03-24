import { after, NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { createNotification, deleteLikeNotification } from '@/lib/notifications'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    
    const { id: postId } = await params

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

    if (postOwnerId) {
      after(async () => {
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
      })
    }

    return NextResponse.json({ liked })
  } catch (error) {
    console.error('Like error:', error)
    return NextResponse.json({ error: 'Failed to toggle like' }, { status: 500 })
  }
}
