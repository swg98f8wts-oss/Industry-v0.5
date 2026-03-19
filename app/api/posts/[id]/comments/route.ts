import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { createMentionNotifications, createNotification } from '@/lib/notifications'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: postId } = await params

    const comments = await withDbRetry((db) => db`
      SELECT c.id, c.content, c.created_at,
             u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.post_id = ${postId}
      ORDER BY c.created_at ASC
      LIMIT 100
    `)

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

    const rows = await withDbRetry((db) => db`
      WITH inserted_comment AS (
        INSERT INTO comments (user_id, post_id, content)
        VALUES (${session.userId}, ${postId}, ${content})
        RETURNING id, user_id, content, created_at
      ),
      post_owner AS (
        SELECT user_id
        FROM posts
        WHERE id = ${postId}
      )
      SELECT ic.id, ic.content, ic.created_at,
             u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials,
             (SELECT user_id FROM post_owner) as post_owner_id
      FROM inserted_comment ic
      JOIN users u ON u.id = ic.user_id
    `)

    const insertedComment = rows[0] as Record<string, unknown>

    const postOwnerId = insertedComment.post_owner_id as string | null
    if (postOwnerId) {
      await withDbRetry((db) =>
        createNotification(db, {
          recipientUserId: postOwnerId,
          actorUserId: session.userId,
          type: 'comment',
          postId,
          commentId: insertedComment.id as string,
        })
      )
    }

    if (typeof content === 'string' && content.trim().length > 0) {
      await withDbRetry((db) =>
        createMentionNotifications(db, {
          actorUserId: session.userId,
          content,
          postId,
          commentId: insertedComment.id as string,
        })
      )
    }

    return NextResponse.json({
      comment: {
        ...insertedComment,
        post_owner_id: undefined,
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Comment create error:', error)
    return NextResponse.json({ error: 'Failed to create comment' }, { status: 500 })
  }
}
