import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id: postId } = await params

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
      )
      SELECT EXISTS (SELECT 1 FROM inserted) as bookmarked
    `)

    return NextResponse.json({ bookmarked: Boolean(rows[0]?.bookmarked) })
  } catch (error) {
    console.error('Bookmark error:', error)
    return NextResponse.json({ error: 'Failed to toggle bookmark' }, { status: 500 })
  }
}
