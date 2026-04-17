import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { loadCommentAccessContext } from '@/lib/server/communities/service'

export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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

    if (accessContext.commentUserId === session.userId) {
      return NextResponse.json({ error: 'You cannot report your own comment' }, { status: 400 })
    }

    await withDbRetry((db) => db`
      INSERT INTO comment_reports (user_id, comment_id)
      VALUES (${session.userId}, ${commentId})
      ON CONFLICT (user_id, comment_id) DO NOTHING
    `)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Report comment error:', error)
    return NextResponse.json({ error: 'Failed to report comment' }, { status: 500 })
  }
}
