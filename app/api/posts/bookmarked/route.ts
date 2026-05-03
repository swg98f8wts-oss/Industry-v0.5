import { NextResponse } from 'next/server'
import { withDbRetry, withIsolatedDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { normalizePostRows } from '@/lib/post-row'
import { attachMediaToPosts, loadPostMediaByPostIds } from '@/lib/post-media-store'
import { attachPollsToPosts, loadPollsByPostId } from '@/lib/post-polls'
import { attachTagsToPosts, loadTagsByPostIds } from '@/lib/post-tags'

export async function GET() {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const posts = await withDbRetry((db) => db`
      WITH bookmarked_posts AS (
        SELECT p.id, p.content, p.image_url, p.quoted_post_id, p.is_repost, p.original_post_id, p.created_at,
               p.likes_count, p.comments_count, p.reposts_count, p.bookmarks_count,
               b.created_at as bookmarked_at,
               u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials,
               qp.id as quoted_id, qp.content as quoted_content, qp.image_url as quoted_image_url,
               qu.username as quoted_username, qu.display_name as quoted_display_name,
               qu.avatar_url as quoted_avatar_url, qu.avatar_color as quoted_avatar_color, qu.avatar_initials as quoted_avatar_initials
        FROM bookmarks b
        JOIN posts p ON p.id = b.post_id
        JOIN users u ON p.user_id = u.id
        LEFT JOIN posts qp
          ON qp.id = p.quoted_post_id
         AND qp.moderation_status = 'visible'
         AND qp.community_id IS NULL
         AND EXISTS (
           SELECT 1
           FROM users quoted_author
           WHERE quoted_author.id = qp.user_id
             AND (
               COALESCE(quoted_author.is_private, false) = false
               OR qp.user_id = ${session.userId}
               OR EXISTS (
                 SELECT 1
                 FROM follows quoted_follow
                 WHERE quoted_follow.follower_id = ${session.userId}
                   AND quoted_follow.following_id = qp.user_id
                   AND quoted_follow.status = 'accepted'
               )
             )
         )
        LEFT JOIN users qu ON qu.id = qp.user_id
        WHERE b.user_id = ${session.userId}
          AND p.community_id IS NULL
          AND p.moderation_status = 'visible'
        ORDER BY b.created_at DESC, p.id DESC
        LIMIT 50
      ),
      my_likes AS (
        SELECT DISTINCT post_id
        FROM likes
        WHERE user_id = ${session.userId}
          AND post_id IN (SELECT id FROM bookmarked_posts)
      ),
      my_reposts AS (
        SELECT DISTINCT post_id
        FROM reposts
        WHERE user_id = ${session.userId}
          AND post_id IN (SELECT id FROM bookmarked_posts)
      )
      SELECT bp.*,
             (ml.post_id IS NOT NULL) as liked,
             (mr.post_id IS NOT NULL) as reposted,
             true as bookmarked
      FROM bookmarked_posts bp
      LEFT JOIN my_likes ml ON ml.post_id = bp.id
      LEFT JOIN my_reposts mr ON mr.post_id = bp.id
      ORDER BY bp.bookmarked_at DESC, bp.id DESC
    `)

    const normalized = normalizePostRows(posts as Array<Record<string, unknown>>)

    const postIds = normalized.map((post) => String(post.id))
    const pollsByPostId = await withIsolatedDbRetry((db) => loadPollsByPostId(db, postIds, session.userId))
    const mediaByPostId = await withIsolatedDbRetry((db) => loadPostMediaByPostIds(db, postIds))
    const tagsByPostId = await withIsolatedDbRetry((db) => loadTagsByPostIds(db, postIds))

    return NextResponse.json({ posts: attachTagsToPosts(attachPollsToPosts(attachMediaToPosts(normalized, mediaByPostId), pollsByPostId), tagsByPostId) })
  } catch (error) {
    console.error('Bookmarked posts error:', error)
    return NextResponse.json({ error: 'Failed to fetch bookmarked posts' }, { status: 500 })
  }
}
