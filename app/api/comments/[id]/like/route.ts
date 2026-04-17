import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { loadCommentAccessContext } from '@/lib/server/communities/service'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const rateLimit = await enforceRateLimit({
      request,
      userId: session.userId,
      policy: {
        scope: 'comment_like',
        ...getRateLimitPolicies().toggleCommentLike,
      },
    })
    if (rateLimit && !rateLimit.allowed) {
      return createRateLimitResponse(rateLimit, 'Too many comment like actions')
    }

    const { id: commentId } = await params
    const accessContext = await withDbRetry((db) => loadCommentAccessContext(db, session.userId, commentId))
    if (!accessContext?.canRead) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 })
    }

    const rows = await withDbRetry((db) => db`
      WITH target_comment AS (
        SELECT id
        FROM comments
        WHERE id = ${commentId}
      ),
      deleted AS (
        DELETE FROM comment_likes
        WHERE user_id = ${session.userId}
          AND comment_id IN (SELECT id FROM target_comment)
        RETURNING 1
      ),
      inserted AS (
        INSERT INTO comment_likes (user_id, comment_id)
        SELECT ${session.userId}, id
        FROM target_comment
        WHERE NOT EXISTS (SELECT 1 FROM deleted)
        ON CONFLICT (user_id, comment_id) DO NOTHING
        RETURNING 1
      )
      SELECT EXISTS(SELECT 1 FROM target_comment) as exists,
             EXISTS(SELECT 1 FROM inserted) as liked
    `)

    if (!rows[0]?.exists) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 })
    }

    return NextResponse.json({ liked: Boolean(rows[0]?.liked) })
  } catch (error) {
    console.error('Comment like error:', error)
    return NextResponse.json({ error: 'Failed to toggle comment like' }, { status: 500 })
  }
}
