import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'

export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id: postId } = await params
    if (!postId) {
      return NextResponse.json({ error: 'Post id is required' }, { status: 400 })
    }

    const rows = await withDbRetry((db) => db`
      SELECT user_id FROM posts WHERE id = ${postId}
    `)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    }

    if (rows[0].user_id === session.userId) {
      return NextResponse.json({ error: 'You cannot report your own post' }, { status: 400 })
    }

    await withDbRetry((db) => db`
      INSERT INTO post_reports (user_id, post_id)
      VALUES (${session.userId}, ${postId})
      ON CONFLICT (user_id, post_id) DO NOTHING
    `)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Report post error:', error)
    return NextResponse.json({ error: 'Failed to report post' }, { status: 500 })
  }
}
