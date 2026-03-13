import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { getSession } from '@/lib/auth'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: postId } = await params

    const comments = await sql`
      SELECT c.id, c.content, c.created_at,
             u.id as user_id, u.username, u.display_name, u.avatar_color, u.avatar_initials
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.post_id = ${postId}
      ORDER BY c.created_at ASC
      LIMIT 100
    `

    return NextResponse.json({ comments })
  } catch (error) {
    console.error('Comments fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch comments' }, { status: 500 })
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id: postId } = await params
    const { content } = await request.json()

    if (!content || content.trim().length === 0) {
      return NextResponse.json({ error: 'Content is required' }, { status: 400 })
    }

    const rows = await sql`
      INSERT INTO comments (user_id, post_id, content) VALUES (${session.userId}, ${postId}, ${content})
      RETURNING id, content, created_at
    `

    const user = await sql`
      SELECT id as user_id, username, display_name, avatar_color, avatar_initials FROM users WHERE id = ${session.userId}
    `

    return NextResponse.json({ comment: { ...rows[0], ...user[0] } }, { status: 201 })
  } catch (error) {
    console.error('Comment create error:', error)
    return NextResponse.json({ error: 'Failed to create comment' }, { status: 500 })
  }
}
