import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { toBool, toInt } from '@/lib/normalize'
import { attachPollsToPosts, loadPollsByPostId } from '@/lib/post-polls'
import { attachTagsToPosts, loadTagsByPostIds } from '@/lib/post-tags'

function normalizePost(post: Record<string, unknown>) {
  return {
    ...post,
    likes_count: toInt(post.likes_count),
    comments_count: toInt(post.comments_count),
    reposts_count: toInt(post.reposts_count),
    liked: toBool(post.liked),
    reposted: toBool(post.reposted),
    bookmarked: toBool(post.bookmarked),
    quoted_post: post.quoted_id ? {
      id: post.quoted_id as string,
      content: String(post.quoted_content ?? ''),
      image_url: (post.quoted_image_url as string | null) ?? null,
      username: String(post.quoted_username ?? ''),
      display_name: String(post.quoted_display_name ?? ''),
      avatar_url: (post.quoted_avatar_url as string | null) ?? null,
      avatar_color: String(post.quoted_avatar_color ?? ''),
      avatar_initials: String(post.quoted_avatar_initials ?? ''),
    } : null,
  }
}

async function getPostById(postId: string, userId: string | null) {
  const rows = await withDbRetry((db) => {
    const userFlagJoins = userId ? db`
      LEFT JOIN likes my_likes
        ON my_likes.post_id = tp.id AND my_likes.user_id = ${userId}
      LEFT JOIN reposts my_reposts
        ON my_reposts.post_id = tp.id AND my_reposts.user_id = ${userId}
      LEFT JOIN bookmarks my_bookmarks
        ON my_bookmarks.post_id = tp.id AND my_bookmarks.user_id = ${userId}
    ` : db``

    return db`
      WITH target_post AS (
        SELECT p.id, p.content, p.image_url, p.quoted_post_id, p.is_repost, p.original_post_id, p.created_at,
               u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials,
               qp.id as quoted_id, qp.content as quoted_content, qp.image_url as quoted_image_url,
               qu.username as quoted_username, qu.display_name as quoted_display_name,
               qu.avatar_url as quoted_avatar_url, qu.avatar_color as quoted_avatar_color, qu.avatar_initials as quoted_avatar_initials
        FROM posts p
        JOIN users u ON u.id = p.user_id
        LEFT JOIN posts qp ON qp.id = p.quoted_post_id
        LEFT JOIN users qu ON qu.id = qp.user_id
        WHERE p.id = ${postId}
        LIMIT 1
      ),
      like_counts AS (
        SELECT post_id, COUNT(*) as likes_count
        FROM likes
        WHERE post_id IN (SELECT id FROM target_post)
        GROUP BY post_id
      ),
      comment_counts AS (
        SELECT post_id, COUNT(*) as comments_count
        FROM comments
        WHERE post_id IN (SELECT id FROM target_post)
        GROUP BY post_id
      ),
      repost_counts AS (
        SELECT post_id, COUNT(*) as reposts_count
        FROM reposts
        WHERE post_id IN (SELECT id FROM target_post)
        GROUP BY post_id
      )
      SELECT tp.*,
             COALESCE(lc.likes_count, 0) as likes_count,
             COALESCE(cc.comments_count, 0) as comments_count,
             COALESCE(rc.reposts_count, 0) as reposts_count,
             ${userId ? db`(my_likes.post_id IS NOT NULL)` : db`false`} as liked,
             ${userId ? db`(my_reposts.post_id IS NOT NULL)` : db`false`} as reposted,
             ${userId ? db`(my_bookmarks.post_id IS NOT NULL)` : db`false`} as bookmarked
      FROM target_post tp
      LEFT JOIN like_counts lc ON lc.post_id = tp.id
      LEFT JOIN comment_counts cc ON cc.post_id = tp.id
      LEFT JOIN repost_counts rc ON rc.post_id = tp.id
      ${userFlagJoins}
      LIMIT 1
    `
  })

  if (rows.length === 0) return null
  return normalizePost(rows[0] as Record<string, unknown>)
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    const { id: postId } = await params
    if (!postId) {
      return NextResponse.json({ error: 'Post id is required' }, { status: 400 })
    }

    const post = await getPostById(postId, session?.userId || null)
    if (!post) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    }

    const [pollsByPostId, tagsByPostId] = await Promise.all([
      withDbRetry((db) => loadPollsByPostId(db, [postId], session?.userId || null)),
      withDbRetry((db) => loadTagsByPostIds(db, [postId])),
    ])

    return NextResponse.json({ post: attachTagsToPosts(attachPollsToPosts([post], pollsByPostId), tagsByPostId)[0] })
  } catch (error) {
    console.error('Post fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch post' }, { status: 500 })
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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

    if (rows[0].user_id !== session.userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    await withDbRetry((db) => db`
      DELETE FROM posts WHERE id = ${postId}
    `)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Delete post error:', error)
    return NextResponse.json({ error: 'Failed to delete post' }, { status: 500 })
  }
}
