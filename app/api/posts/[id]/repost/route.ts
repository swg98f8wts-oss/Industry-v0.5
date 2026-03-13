import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { getSession } from '@/lib/auth'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id: postId } = await params

    const existing = await sql`
      SELECT id FROM reposts WHERE user_id = ${session.userId} AND post_id = ${postId}
    `

    if (existing.length > 0) {
      await sql`DELETE FROM reposts WHERE user_id = ${session.userId} AND post_id = ${postId}`
      return NextResponse.json({ reposted: false })
    } else {
      await sql`INSERT INTO reposts (user_id, post_id) VALUES (${session.userId}, ${postId})`
      return NextResponse.json({ reposted: true })
    }
  } catch (error) {
    console.error('Repost error:', error)
    return NextResponse.json({ error: 'Failed to toggle repost' }, { status: 500 })
  }
}
