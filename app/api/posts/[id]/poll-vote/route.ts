import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { loadPollsByPostId } from '@/lib/post-polls'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id: postId } = await params
    const { optionId } = await request.json()

    if (!optionId || typeof optionId !== 'string') {
      return NextResponse.json({ error: 'Poll option is required' }, { status: 400 })
    }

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
      await withDbRetry((db) => db.unsafe(
        'DELETE FROM post_poll_votes WHERE poll_id = $1 AND user_id = $2',
        [pollId, session.userId],
      ))
    } else if (currentOptionId) {
      await withDbRetry((db) => db.unsafe(
        'UPDATE post_poll_votes SET option_id = $1 WHERE poll_id = $2 AND user_id = $3',
        [optionId, pollId, session.userId],
      ))
    } else {
      await withDbRetry((db) => db.unsafe(
        'INSERT INTO post_poll_votes (poll_id, option_id, user_id) VALUES ($1, $2, $3) ON CONFLICT (poll_id, user_id) DO NOTHING',
        [pollId, optionId, session.userId],
      ))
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
