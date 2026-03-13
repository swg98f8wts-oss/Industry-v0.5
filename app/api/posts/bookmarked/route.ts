import { NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { toBool, toInt } from '@/lib/normalize'

export async function GET() {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const posts = await sql`
      SELECT p.id, p.content, p.image_url, p.quoted_post_id, p.is_repost, p.original_post_id, p.created_at,
             u.id as user_id, u.username, u.display_name, u.avatar_color, u.avatar_initials,
             (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as likes_count,
             (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comments_count,
             (SELECT COUNT(*) FROM reposts WHERE post_id = p.id) as reposts_count,
             (SELECT COUNT(*) FROM likes WHERE post_id = p.id AND user_id = ${session.userId}) > 0 as liked,
             (SELECT COUNT(*) FROM reposts WHERE post_id = p.id AND user_id = ${session.userId}) > 0 as reposted,
             true as bookmarked
      FROM posts p
      JOIN users u ON p.user_id = u.id
      JOIN bookmarks b ON b.post_id = p.id AND b.user_id = ${session.userId}
      ORDER BY b.created_at DESC
      LIMIT 50
    `

    const normalized = posts.map((post: Record<string, unknown>) => ({
      ...post,
      likes_count: toInt(post.likes_count),
      comments_count: toInt(post.comments_count),
      reposts_count: toInt(post.reposts_count),
      liked: toBool(post.liked),
      reposted: toBool(post.reposted),
      bookmarked: toBool(post.bookmarked),
    }))

    return NextResponse.json({ posts: normalized })
  } catch (error) {
    console.error('Bookmarked posts error:', error)
    return NextResponse.json({ error: 'Failed to fetch bookmarked posts' }, { status: 500 })
  }
}
