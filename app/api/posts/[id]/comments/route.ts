import { after, NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { createMentionNotifications, createNotification } from '@/lib/notifications'
import { toBool, toInt } from '@/lib/normalize'
import { decodeCreatedAtCursor, encodeCreatedAtCursor } from '@/lib/server/pagination'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    const { id: postId } = await params
    const { searchParams } = new URL(request.url)
    const cursorParam = searchParams.get('cursor')
    const decodedCursor = decodeCreatedAtCursor(cursorParam)
    const requestedLimit = Number(searchParams.get('limit') ?? '')
    const pageSize =
      Number.isFinite(requestedLimit) && requestedLimit > 0
        ? Math.min(Math.floor(requestedLimit), 100)
        : 100

    if (cursorParam && !decodedCursor) {
      return NextResponse.json({ error: 'Invalid cursor' }, { status: 400 })
    }

    const rows = await withDbRetry((db) => db`
      WITH target_comments AS (
        SELECT c.id, c.content, c.created_at,
               u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials
        FROM comments c
        JOIN users u ON c.user_id = u.id
        WHERE c.post_id = ${postId}
          ${decodedCursor ? db`
            AND (
              c.created_at > ${decodedCursor.createdAt}
              OR (c.created_at = ${decodedCursor.createdAt} AND c.id > ${decodedCursor.id})
            )
          ` : db``}
        ORDER BY c.created_at ASC, c.id ASC
        LIMIT ${pageSize + 1}
      ),
      comment_like_counts AS (
        SELECT comment_id, COUNT(*) as likes_count
        FROM comment_likes
        WHERE comment_id IN (SELECT id FROM target_comments)
        GROUP BY comment_id
      ),
      my_comment_likes AS (
        SELECT DISTINCT comment_id
        FROM comment_likes
        WHERE comment_id IN (SELECT id FROM target_comments)
          ${session ? db`AND user_id = ${session.userId}` : db`AND false`}
      )
      SELECT tc.*,
             COALESCE(clc.likes_count, 0) as likes_count,
             ${session ? db`(mcl.comment_id IS NOT NULL)` : db`false`} as liked
      FROM target_comments tc
      LEFT JOIN comment_like_counts clc ON clc.comment_id = tc.id
      LEFT JOIN my_comment_likes mcl ON mcl.comment_id = tc.id
      ORDER BY tc.created_at ASC, tc.id ASC
    `)

    const visibleRows = rows.slice(0, pageSize)
    const lastRow = visibleRows.at(-1)
    const nextCursor =
      rows.length > pageSize && lastRow
        ? encodeCreatedAtCursor({
            createdAt: String(lastRow.created_at),
            id: String(lastRow.id),
          })
        : null

    const comments = visibleRows.map((comment) => ({
      ...comment,
      likes_count: toInt(comment.likes_count),
      liked: toBool(comment.liked),
    }))

    return NextResponse.json({ comments, nextCursor })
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
      ),
      updated_post AS (
        UPDATE posts
        SET comments_count = GREATEST(
          COALESCE(comments_count, 0) + (SELECT COUNT(*) FROM inserted_comment),
          0
        )
        WHERE id IN (SELECT post_id FROM inserted_comment)
        RETURNING 1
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
