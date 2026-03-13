import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { toBool, toInt } from '@/lib/normalize'

export async function GET(request: NextRequest) {
  try {
    const session = await getSession()
    const userId = session?.userId || null
    const { searchParams } = new URL(request.url)
    const tab = searchParams.get('tab') || 'for-you'
    const profileUserId = searchParams.get('userId')
    const search = searchParams.get('search')

    let posts

    if (search) {
      const q = `%${search}%`
      posts = await sql`
        SELECT p.id, p.content, p.image_url, p.quoted_post_id, p.is_repost, p.original_post_id, p.created_at,
               u.id as user_id, u.username, u.display_name, u.avatar_color, u.avatar_initials,
               (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as likes_count,
               (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comments_count,
               (SELECT COUNT(*) FROM reposts WHERE post_id = p.id) as reposts_count,
               ${userId ? sql`(SELECT COUNT(*) FROM likes WHERE post_id = p.id AND user_id = ${userId}) > 0` : sql`false`} as liked,
               ${userId ? sql`(SELECT COUNT(*) FROM reposts WHERE post_id = p.id AND user_id = ${userId}) > 0` : sql`false`} as reposted,
               ${userId ? sql`(SELECT COUNT(*) FROM bookmarks WHERE post_id = p.id AND user_id = ${userId}) > 0` : sql`false`} as bookmarked
        FROM posts p
        JOIN users u ON p.user_id = u.id
        WHERE (p.content ILIKE ${q} OR u.display_name ILIKE ${q} OR u.username ILIKE ${q})
          AND p.is_repost = false
        ORDER BY p.created_at DESC
        LIMIT 50
      `
    } else if (profileUserId) {
      posts = await sql`
        SELECT p.id, p.content, p.image_url, p.quoted_post_id, p.is_repost, p.original_post_id, p.created_at,
               u.id as user_id, u.username, u.display_name, u.avatar_color, u.avatar_initials,
               (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as likes_count,
               (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comments_count,
               (SELECT COUNT(*) FROM reposts WHERE post_id = p.id) as reposts_count,
               ${userId ? sql`(SELECT COUNT(*) FROM likes WHERE post_id = p.id AND user_id = ${userId}) > 0` : sql`false`} as liked,
               ${userId ? sql`(SELECT COUNT(*) FROM reposts WHERE post_id = p.id AND user_id = ${userId}) > 0` : sql`false`} as reposted,
               ${userId ? sql`(SELECT COUNT(*) FROM bookmarks WHERE post_id = p.id AND user_id = ${userId}) > 0` : sql`false`} as bookmarked
        FROM posts p
        JOIN users u ON p.user_id = u.id
        WHERE p.user_id = ${profileUserId} AND p.is_repost = false
        ORDER BY p.created_at DESC
        LIMIT 50
      `
    } else if (tab === 'following' && userId) {
      posts = await sql`
        SELECT p.id, p.content, p.image_url, p.quoted_post_id, p.is_repost, p.original_post_id, p.created_at,
               u.id as user_id, u.username, u.display_name, u.avatar_color, u.avatar_initials,
               (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as likes_count,
               (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comments_count,
               (SELECT COUNT(*) FROM reposts WHERE post_id = p.id) as reposts_count,
               ${userId ? sql`(SELECT COUNT(*) FROM likes WHERE post_id = p.id AND user_id = ${userId}) > 0` : sql`false`} as liked,
               ${userId ? sql`(SELECT COUNT(*) FROM reposts WHERE post_id = p.id AND user_id = ${userId}) > 0` : sql`false`} as reposted,
               ${userId ? sql`(SELECT COUNT(*) FROM bookmarks WHERE post_id = p.id AND user_id = ${userId}) > 0` : sql`false`} as bookmarked
        FROM posts p
        JOIN users u ON p.user_id = u.id
        WHERE p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ${userId})
           OR p.user_id = ${userId}
        ORDER BY p.created_at DESC
        LIMIT 50
      `
    } else {
      posts = await sql`
        SELECT p.id, p.content, p.image_url, p.quoted_post_id, p.is_repost, p.original_post_id, p.created_at,
               u.id as user_id, u.username, u.display_name, u.avatar_color, u.avatar_initials,
               (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as likes_count,
               (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comments_count,
               (SELECT COUNT(*) FROM reposts WHERE post_id = p.id) as reposts_count,
               ${userId ? sql`(SELECT COUNT(*) FROM likes WHERE post_id = p.id AND user_id = ${userId}) > 0` : sql`false`} as liked,
               ${userId ? sql`(SELECT COUNT(*) FROM reposts WHERE post_id = p.id AND user_id = ${userId}) > 0` : sql`false`} as reposted,
               ${userId ? sql`(SELECT COUNT(*) FROM bookmarks WHERE post_id = p.id AND user_id = ${userId}) > 0` : sql`false`} as bookmarked
        FROM posts p
        JOIN users u ON p.user_id = u.id
        ORDER BY p.created_at DESC
        LIMIT 50
      `
    }

    // Fetch quoted posts if any
    const postsWithQuotes = await Promise.all(
      posts.map(async (post: Record<string, unknown>) => {
        let quotedPost = null
        if (post.quoted_post_id) {
          const qp = await sql`
            SELECT p.id, p.content, p.image_url, u.username, u.display_name, u.avatar_color, u.avatar_initials
            FROM posts p JOIN users u ON p.user_id = u.id
            WHERE p.id = ${post.quoted_post_id as string}
          `
          if (qp.length > 0) quotedPost = qp[0]
        }
        return { ...post, quoted_post: quotedPost }
      })
    )

    const normalized = postsWithQuotes.map((post: Record<string, unknown>) => ({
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
    console.error('Posts fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch posts' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { content, imageUrl, quotedPostId } = await request.json()

    if (!content && !imageUrl) {
      return NextResponse.json({ error: 'Content or image is required' }, { status: 400 })
    }

    if (content && content.length > 280) {
      return NextResponse.json({ error: 'Content exceeds 280 characters' }, { status: 400 })
    }

    const rows = await sql`
      INSERT INTO posts (user_id, content, image_url, quoted_post_id)
      VALUES (${session.userId}, ${content || ''}, ${imageUrl || null}, ${quotedPostId || null})
      RETURNING id, content, image_url, quoted_post_id, is_repost, original_post_id, created_at
    `

    const post = rows[0]

    const user = await sql`
      SELECT id as user_id, username, display_name, avatar_color, avatar_initials FROM users WHERE id = ${session.userId}
    `

    return NextResponse.json({
      post: {
        ...post,
        ...user[0],
        likes_count: 0,
        comments_count: 0,
        reposts_count: 0,
        liked: false,
        reposted: false,
        bookmarked: false,
        quoted_post: null,
      }
    }, { status: 201 })
  } catch (error) {
    console.error('Post create error:', error)
    return NextResponse.json({ error: 'Failed to create post' }, { status: 500 })
  }
}
