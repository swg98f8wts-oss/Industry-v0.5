import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { getSession } from '@/lib/auth'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id: targetUserId } = await params

    if (session.userId === targetUserId) {
      return NextResponse.json({ error: 'Cannot follow yourself' }, { status: 400 })
    }

    const existing = await sql`
      SELECT id FROM follows WHERE follower_id = ${session.userId} AND following_id = ${targetUserId}
    `

    if (existing.length > 0) {
      await sql`DELETE FROM follows WHERE follower_id = ${session.userId} AND following_id = ${targetUserId}`
      return NextResponse.json({ following: false })
    } else {
      await sql`INSERT INTO follows (follower_id, following_id) VALUES (${session.userId}, ${targetUserId})`
      return NextResponse.json({ following: true })
    }
  } catch (error) {
    console.error('Follow error:', error)
    return NextResponse.json({ error: 'Failed to toggle follow' }, { status: 500 })
  }
}
