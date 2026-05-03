import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { loadPollsByPostId } from '@/lib/post-polls'
import { loadPostAccessContext } from '@/lib/server/communities/service'
import { getPostValidationErrorMessage, pollVotePayloadSchema } from '@/lib/server/validation/posts'
import { isUuid } from '@/lib/events/types'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id: postId } = await params
    if (!isUuid(postId)) {
      return NextResponse.json({ error: 'Invalid post id' }, { status: 400 })
    }

    const accessContext = await withDbRetry((db) => loadPostAccessContext(db, session.userId, postId))
    if (!accessContext?.canRead) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    }

    const payload = await request.json().catch(() => null)
    const parsed = pollVotePayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getPostValidationErrorMessage(parsed.error) }, { status: 400 })
    }
    const { optionId } = parsed.data

    const rows = await withDbRetry((db) => db`
      SELECT pp.id as poll_id,
             pv.option_id as current_option_id
      FROM post_polls pp
      JOIN post_poll_options po ON po.poll_id = pp.id
      LEFT JOIN post_poll_votes pv
        ON pv.poll_id = pp.id AND pv.user_id = ${session.userId}
      WHERE pp.post_id = ${postId} AND po.id = ${optionId}
      LIMIT 1
    `)

    if (rows.length === 0) {
      const error = new Error('Poll option not found')
      ;(error as Error & { status?: number }).status = 400
      throw error
    }

    const pollId = rows[0].poll_id as string
    const currentOptionId = (rows[0].current_option_id as string | null) ?? null

    if (currentOptionId === optionId) {
      await withDbRetry((db) => db`
        DELETE FROM post_poll_votes
        WHERE poll_id = ${pollId} AND user_id = ${session.userId}
      `)
    } else if (currentOptionId) {
      await withDbRetry((db) => db`
        UPDATE post_poll_votes
        SET option_id = ${optionId}
        WHERE poll_id = ${pollId} AND user_id = ${session.userId}
      `)
    } else {
      await withDbRetry((db) => db`
        INSERT INTO post_poll_votes (poll_id, option_id, user_id)
        VALUES (${pollId}, ${optionId}, ${session.userId})
        ON CONFLICT (poll_id, user_id) DO NOTHING
      `)
    }

    const pollsByPostId = await withDbRetry((db) =>
      loadPollsByPostId(db, [postId], session.userId)
    )

    return NextResponse.json({ poll: pollsByPostId.get(postId) ?? null })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to vote in poll'
    console.error('Poll vote error:', error)
    const status = typeof error === 'object' && error && 'status' in error && typeof error.status === 'number'
      ? error.status
      : 500
    return NextResponse.json({ error: message }, { status })
  }
}
