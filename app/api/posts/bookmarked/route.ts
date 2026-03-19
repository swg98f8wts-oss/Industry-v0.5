import { NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { toBool, toInt } from '@/lib/normalize'
import { attachPollsToPosts, loadPollsByPostId } from '@/lib/post-polls'
import { attachTagsToPosts, loadTagsByPostIds } from '@/lib/post-tags'

export async function GET() {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const posts = await withDbRetry((db) => db`
      SELECT p.id, p.content, p.image_url, p.quoted_post_id, p.is_repost, p.original_post_id, p.created_at,
             u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials,
             qp.id as quoted_id, qp.content as quoted_content, qp.image_url as quoted_image_url,
             qu.username as quoted_username, qu.display_name as quoted_display_name,
             qu.avatar_url as quoted_avatar_url, qu.avatar_color as quoted_avatar_color, qu.avatar_initials as quoted_avatar_initials,
             (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as likes_count,
             (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comments_count,
             (SELECT COUNT(*) FROM reposts WHERE post_id = p.id) as reposts_count,
             (SELECT COUNT(*) FROM likes WHERE post_id = p.id AND user_id = ${session.userId}) > 0 as liked,
             (SELECT COUNT(*) FROM reposts WHERE post_id = p.id AND user_id = ${session.userId}) > 0 as reposted,
             true as bookmarked
      FROM posts p
      JOIN users u ON p.user_id = u.id
      LEFT JOIN posts qp ON qp.id = p.quoted_post_id
      LEFT JOIN users qu ON qu.id = qp.user_id
      JOIN bookmarks b ON b.post_id = p.id AND b.user_id = ${session.userId}
      ORDER BY b.created_at DESC
      LIMIT 50
    `)

    const normalized = posts.map((post: Record<string, unknown>) => ({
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
    }))

    const postIds = normalized.map((post) => String(post.id))
    const [pollsByPostId, tagsByPostId] = await Promise.all([
      withDbRetry((db) => loadPollsByPostId(db, postIds, session.userId)),
      withDbRetry((db) => loadTagsByPostIds(db, postIds)),
    ])

    return NextResponse.json({ posts: attachTagsToPosts(attachPollsToPosts(normalized, pollsByPostId), tagsByPostId) })
  } catch (error) {
    console.error('Bookmarked posts error:', error)
    return NextResponse.json({ error: 'Failed to fetch bookmarked posts' }, { status: 500 })
  }
}
