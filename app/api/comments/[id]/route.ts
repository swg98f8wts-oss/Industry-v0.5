import { after, NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { enqueueBackgroundJob } from '@/lib/server/jobs/queue'
import { loadCommentAccessContext } from '@/lib/server/communities/service'
import { processImmediateBackgroundJobsSafely } from '@/lib/server/jobs/processor'

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id: commentId } = await params
    if (!commentId) {
      return NextResponse.json({ error: 'Comment id is required' }, { status: 400 })
    }

    const accessContext = await withDbRetry((db) => loadCommentAccessContext(db, session.userId, commentId))
    if (!accessContext?.canRead) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 })
    }

    const rows = await withDbRetry((db) => db`
      SELECT c.id, c.user_id, c.post_id, p.user_id as post_owner_id
      FROM comments c
      JOIN posts p ON p.id = c.post_id
      WHERE c.id = ${commentId}
      LIMIT 1
    `)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 })
    }

    if (rows[0].user_id !== session.userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const unreadRows = await withDbRetry((db) => db<{ recipient_user_id: string; unread_count: number }[]>`
      SELECT recipient_user_id, COUNT(*)::int as unread_count
      FROM notifications
      WHERE comment_id = ${commentId}
        AND read_at IS NULL
      GROUP BY recipient_user_id
    `)

    await withDbRetry((db) => db`
      WITH deleted_comment AS (
        DELETE FROM comments
        WHERE id = ${commentId}
        RETURNING post_id
      )
      UPDATE posts
      SET comments_count = GREATEST(COALESCE(comments_count, 0) - 1, 0)
      WHERE id IN (SELECT post_id FROM deleted_comment)
    `)

    const postOwnerId = rows[0].post_owner_id as string | null
    try {
      await enqueueBackgroundJob('comment_delete_side_effects', {
        actorUserId: session.userId,
        postOwnerId,
      })
    } catch (jobError) {
      console.error('Comment delete side-effect job enqueue error:', jobError)
    }

    after(async () => {
      await processImmediateBackgroundJobsSafely()
    })

    for (const row of unreadRows) {
      await withDbRetry((db) => db`
        UPDATE users
        SET unread_notifications_count = GREATEST(
          COALESCE(unread_notifications_count, 0) - ${Number(row.unread_count ?? 0)},
          0
        )
        WHERE id = ${row.recipient_user_id}
      `)
    }

    return NextResponse.json({
      ok: true,
      comment_id: commentId,
      post_id: String(rows[0].post_id),
    })
  } catch (error) {
    console.error('Comment delete error:', error)
    return NextResponse.json({ error: 'Failed to delete comment' }, { status: 500 })
  }
}
