import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { decodeForYouCursor } from '@/lib/feed/cursor'
import { loadForYouFallbackPage } from '@/lib/feed/fallback'
import { hydrateFeedPosts } from '@/lib/feed/hydrate'
import { toBool, toInt } from '@/lib/normalize'
import { attachPollsToPosts, loadPollsByPostId } from '@/lib/post-polls'
import { createMentionNotifications } from '@/lib/notifications'
import { attachTagsToPosts, insertPostTags, loadTagsByPostIds, normalizePostTags } from '@/lib/post-tags'

export async function GET(request: NextRequest) {
  try {
    const session = await getSession()
    const userId = session?.userId || null
    const { searchParams } = new URL(request.url)
    const tab = searchParams.get('tab') || 'for-you'
    const cursorParam = searchParams.get('cursor')
    const profileUserId = searchParams.get('userId')
    const search = searchParams.get('search')
    const tag = (searchParams.get('tag') || '').trim().replace(/^#/, '').toLowerCase()
    const decodedCursor = decodeForYouCursor(cursorParam)
    const requestedLimit = Number(searchParams.get('limit') ?? '')
    const pageSize =
      Number.isFinite(requestedLimit) && requestedLimit > 0
        ? Math.min(Math.floor(requestedLimit), 20)
        : 15

    if (cursorParam && !decodedCursor) {
      return NextResponse.json({ error: 'Invalid cursor' }, { status: 400 })
    }

    if (!tag && !search && !profileUserId && tab === 'for-you') {
      const page = await withDbRetry((db) => loadForYouFallbackPage(db, {
        userId,
        cursor: decodedCursor,
        pageSize,
      }))
      const posts = await withDbRetry((db) => hydrateFeedPosts(db, {
        userId,
        metrics: page.metrics,
      }))
      const postIds = posts.map((post) => post.id)
      const [pollsByPostId, tagsByPostId] = await Promise.all([
        withDbRetry((db) => loadPollsByPostId(db, postIds, userId)),
        withDbRetry((db) => loadTagsByPostIds(db, postIds)),
      ])

      return NextResponse.json({
        nextCursor: page.nextCursor,
        posts: attachTagsToPosts(attachPollsToPosts(posts, pollsByPostId), tagsByPostId),
      })
    }

    const posts = await withDbRetry((db) => {
      let whereClause = db``
      if (tag) {
        whereClause = db`
          WHERE p.is_repost = false
            AND EXISTS (
              SELECT 1
              FROM post_tags pt
              WHERE pt.post_id = p.id
                AND pt.tag = ${tag}
            )
        `
      } else if (search) {
        const q = `%${search}%`
        whereClause = db`
          WHERE p.content ILIKE ${q}
            AND p.is_repost = false
        `
      } else if (profileUserId) {
        whereClause = db`
          WHERE p.user_id = ${profileUserId} AND p.is_repost = false
        `
      } else if (tab === 'following' && userId) {
        whereClause = db`
          WHERE p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ${userId})
             OR p.user_id = ${userId}
        `
      }

      const userFlagJoins = userId ? db`
        LEFT JOIN (
          SELECT DISTINCT post_id FROM likes
          WHERE user_id = ${userId} AND post_id IN (SELECT id FROM feed_posts)
        ) my_likes ON my_likes.post_id = fp.id
        LEFT JOIN (
          SELECT DISTINCT post_id FROM reposts
          WHERE user_id = ${userId} AND post_id IN (SELECT id FROM feed_posts)
        ) my_reposts ON my_reposts.post_id = fp.id
        LEFT JOIN (
          SELECT DISTINCT post_id FROM bookmarks
          WHERE user_id = ${userId} AND post_id IN (SELECT id FROM feed_posts)
        ) my_bookmarks ON my_bookmarks.post_id = fp.id
      ` : db``

      return db`
      WITH feed_posts AS (
        SELECT p.id, p.content, p.image_url, p.quoted_post_id, p.is_repost, p.original_post_id, p.created_at,
               u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials,
               qp.id as quoted_id, qp.content as quoted_content, qp.image_url as quoted_image_url,
               qu.username as quoted_username, qu.display_name as quoted_display_name,
               qu.avatar_url as quoted_avatar_url, qu.avatar_color as quoted_avatar_color, qu.avatar_initials as quoted_avatar_initials
        FROM posts p
        JOIN users u ON p.user_id = u.id
        LEFT JOIN posts qp ON qp.id = p.quoted_post_id
        LEFT JOIN users qu ON qu.id = qp.user_id
        ${whereClause}
        ORDER BY p.created_at DESC
        LIMIT 50
      ),
      like_counts AS (
        SELECT post_id, COUNT(*) as likes_count
        FROM likes
        WHERE post_id IN (SELECT id FROM feed_posts)
        GROUP BY post_id
      ),
      comment_counts AS (
        SELECT post_id, COUNT(*) as comments_count
        FROM comments
        WHERE post_id IN (SELECT id FROM feed_posts)
        GROUP BY post_id
      ),
      repost_counts AS (
        SELECT post_id, COUNT(*) as reposts_count
        FROM reposts
        WHERE post_id IN (SELECT id FROM feed_posts)
        GROUP BY post_id
      )
      SELECT fp.*,
             COALESCE(lc.likes_count, 0) as likes_count,
             COALESCE(cc.comments_count, 0) as comments_count,
             COALESCE(rc.reposts_count, 0) as reposts_count,
             ${userId ? db`(my_likes.post_id IS NOT NULL)` : db`false`} as liked,
             ${userId ? db`(my_reposts.post_id IS NOT NULL)` : db`false`} as reposted,
             ${userId ? db`(my_bookmarks.post_id IS NOT NULL)` : db`false`} as bookmarked
      FROM feed_posts fp
      LEFT JOIN like_counts lc ON lc.post_id = fp.id
      LEFT JOIN comment_counts cc ON cc.post_id = fp.id
      LEFT JOIN repost_counts rc ON rc.post_id = fp.id
      ${userFlagJoins}
      ORDER BY fp.created_at DESC
      `
    })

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
      withDbRetry((db) => loadPollsByPostId(db, postIds, userId)),
      withDbRetry((db) => loadTagsByPostIds(db, postIds)),
    ])

    return NextResponse.json({ posts: attachTagsToPosts(attachPollsToPosts(normalized, pollsByPostId), tagsByPostId) })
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

    const { content, imageUrl, quotedPostId, pollOptions, tags } = await request.json()
    const normalizedPollOptions = Array.isArray(pollOptions)
      ? pollOptions
          .map((option) => (typeof option === 'string' ? option.trim() : ''))
          .filter((option) => option.length > 0)
      : []
    const normalizedTags = normalizePostTags(tags)

    if (!content && !imageUrl && normalizedPollOptions.length === 0) {
      return NextResponse.json({ error: 'Content, image, or poll is required' }, { status: 400 })
    }

    if (content && content.length > 1000) {
      return NextResponse.json({ error: 'Content exceeds 1000 characters' }, { status: 400 })
    }

    if (normalizedPollOptions.length === 1 || normalizedPollOptions.length > 4) {
      return NextResponse.json({ error: 'Poll must have between 2 and 4 options' }, { status: 400 })
    }

    const rows = await withDbRetry((db) => db`
        WITH inserted_post AS (
          INSERT INTO posts (user_id, content, image_url, quoted_post_id)
          VALUES (${session.userId}, ${content || ''}, ${imageUrl || null}, ${quotedPostId || null})
          RETURNING id, user_id, content, image_url, quoted_post_id, is_repost, original_post_id, created_at
        )
        SELECT ip.id, ip.content, ip.image_url, ip.quoted_post_id, ip.is_repost, ip.original_post_id, ip.created_at,
               u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials
        FROM inserted_post ip
        JOIN users u ON u.id = ip.user_id
      `)

    const insertedPost = rows[0] as Record<string, unknown>
    let poll: Record<string, unknown> | null = null

    if (normalizedPollOptions.length >= 2) {
      try {
        const pollRows = await withDbRetry((db) => db.unsafe(
          'INSERT INTO post_polls (post_id) VALUES ($1) RETURNING id',
          [insertedPost.id as string],
        ))
        const pollId = pollRows[0].id as string

        for (const [index, option] of normalizedPollOptions.entries()) {
          await withDbRetry((db) => db.unsafe(
            'INSERT INTO post_poll_options (poll_id, label, position) VALUES ($1, $2, $3)',
            [pollId, option, index],
          ))
        }

        poll = {
          id: pollId,
          total_votes: 0,
          user_vote_option_id: null,
          options: normalizedPollOptions.map((option, index) => ({
            id: `temp-${index}`,
            label: option,
            position: index,
            votes_count: 0,
            percentage: 0,
          })),
        }
      } catch (error) {
        await withDbRetry((db) => db`
          DELETE FROM posts
          WHERE id = ${insertedPost.id as string}
        `).catch(() => {})
        throw error
      }
    }

    if (typeof content === 'string' && content.trim().length > 0) {
      await withDbRetry((db) =>
        createMentionNotifications(db, {
          actorUserId: session.userId,
          content,
          postId: insertedPost.id as string,
        })
      )
    }

    if (normalizedTags.length > 0) {
      await withDbRetry((db) => insertPostTags(db, insertedPost.id as string, normalizedTags))
    }

    return NextResponse.json({
      post: {
        ...insertedPost,
        tags: normalizedTags.map((tag) => `#${tag}`),
        likes_count: 0,
        comments_count: 0,
        reposts_count: 0,
        liked: false,
        reposted: false,
        bookmarked: false,
        quoted_post: null,
        poll,
      }
    }, { status: 201 })
  } catch (error) {
    console.error('Post create error:', error)
    return NextResponse.json({ error: 'Failed to create post' }, { status: 500 })
  }
}
