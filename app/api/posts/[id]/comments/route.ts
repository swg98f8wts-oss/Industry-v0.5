import { after, NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { createMentionNotifications, createNotification } from '@/lib/notifications'
import { toBool, toInt } from '@/lib/normalize'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    const { id: postId } = await params

    const rows = await withDbRetry((db) => db`
      SELECT c.id, c.content, c.created_at,
             u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials,
             (SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id) as likes_count,
             ${session ? db`(SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = ${session.userId}) > 0` : db`false`} as liked
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.post_id = ${postId}
      ORDER BY c.created_at ASC
      LIMIT 100
    `)

    const comments = rows.map((comment) => ({
      ...comment,
      likes_count: toInt(comment.likes_count),
      liked: toBool(comment.liked),
    }))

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
      WITH target_post AS (
        SELECT id, user_id as post_owner_id
        FROM posts
        WHERE id = ${postId}
        LIMIT 1
      ),
      inserted_comment AS (
        INSERT INTO comments (user_id, post_id, content)
        SELECT ${session.userId}, tp.id, ${content}
        FROM target_post tp
        RETURNING id, user_id, post_id, content, created_at
      )
      SELECT ic.id, ic.content, ic.created_at,
             u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials,
             tp.post_owner_id
      FROM inserted_comment ic
      JOIN users u ON u.id = ic.user_id
      JOIN target_post tp ON tp.id = ic.post_id
    `)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    }

    const insertedComment = rows[0] as Record<string, unknown>

    const postOwnerId = insertedComment.post_owner_id as string | null
    const commentId = insertedComment.id as string

    after(async () => {
      if (postOwnerId) {
        try {
          await withDbRetry((db) =>
            createNotification(db, {
              recipientUserId: postOwnerId,
              actorUserId: session.userId,
              type: 'comment',
              postId,
              commentId,
            })
          )
        } catch (notificationError) {
          console.error('Comment notification error:', notificationError)
        }
      }

      if (typeof content === 'string' && content.trim().length > 0) {
        try {
          await withDbRetry((db) =>
            createMentionNotifications(db, {
              actorUserId: session.userId,
              content,
              postId,
              commentId,
            })
          )
        } catch (mentionError) {
          console.error('Comment mention notification error:', mentionError)
        }
      }
    })

    return NextResponse.json({
      comment: {
        ...insertedComment,
        post_owner_id: undefined,
        likes_count: 0,
        liked: false,
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Comment create error:', error)
    return NextResponse.json({ error: 'Failed to create comment' }, { status: 500 })
  }
}
