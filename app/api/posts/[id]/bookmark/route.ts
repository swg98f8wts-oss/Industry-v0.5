import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { getSession } from '@/lib/auth'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id: postId } = await params

    const existing = await sql`
      SELECT id FROM bookmarks WHERE user_id = ${session.userId} AND post_id = ${postId}
    `

    if (existing.length > 0) {
      await sql`DELETE FROM bookmarks WHERE user_id = ${session.userId} AND post_id = ${postId}`
      return NextResponse.json({ bookmarked: false })
    } else {
      await sql`INSERT INTO bookmarks (user_id, post_id) VALUES (${session.userId}, ${postId})`
      return NextResponse.json({ bookmarked: true })
    }
  } catch (error) {
    console.error('Bookmark error:', error)
    return NextResponse.json({ error: 'Failed to toggle bookmark' }, { status: 500 })
  }
}
