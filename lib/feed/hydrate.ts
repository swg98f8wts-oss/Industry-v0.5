import postgres from 'postgres'
import { toBool } from '@/lib/normalize'
import type { FeedPostHydrationMetrics } from '@/lib/feed/types'
import type { Post } from '@/lib/types'

type Db = ReturnType<typeof postgres>

type FeedPostRow = {
  id: string
  content: string
  image_url: string | null
  quoted_post_id: string | null
  is_repost: boolean
  original_post_id: string | null
  created_at: string
  user_id: string
  username: string
  display_name: string
  avatar_url: string | null
  avatar_color: string
  avatar_initials: string
  quoted_id: string | null
  quoted_content: string | null
  quoted_image_url: string | null
  quoted_username: string | null
  quoted_display_name: string | null
  quoted_avatar_url: string | null
  quoted_avatar_color: string | null
  quoted_avatar_initials: string | null
  likes_count: number | string
  comments_count: number | string
  reposts_count: number | string
  bookmarks_count: number | string
  liked: boolean | string | number
  reposted: boolean | string | number
  bookmarked: boolean | string | number
  community_id?: string | null
  community_name?: string | null
  community_visibility?: "public" | "restricted" | "private" | null
}

type FeedHydrationSeed = {
  id: string
  likesCount?: number
  commentsCount?: number
  repostsCount?: number
  bookmarksCount?: number
}

function resolveCount(value: number | undefined, fallback: number | string) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof fallback === 'number' && Number.isFinite(fallback)) {
    return fallback
  }

  if (typeof fallback === 'string' && fallback.trim().length > 0) {
    const parsed = Number(fallback)
    if (Number.isFinite(parsed)) {
      return parsed
    }
  }

  return 0
}

function normalizeBasePost(
  row: FeedPostRow,
  metrics: FeedHydrationSeed,
): Post {
  return {
    id: row.id,
    content: row.content,
    image_url: row.image_url,
    quoted_post_id: row.quoted_post_id,
    is_repost: row.is_repost,
    original_post_id: row.original_post_id,
    created_at: row.created_at,
    user_id: row.user_id,
    username: row.username,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    avatar_color: row.avatar_color,
    avatar_initials: row.avatar_initials,
    likes_count: resolveCount(metrics.likesCount, row.likes_count),
    comments_count: resolveCount(metrics.commentsCount, row.comments_count),
    reposts_count: resolveCount(metrics.repostsCount, row.reposts_count),
    bookmarks_count: resolveCount(metrics.bookmarksCount, row.bookmarks_count),
    liked: toBool(row.liked),
    reposted: toBool(row.reposted),
    bookmarked: toBool(row.bookmarked),
    community: row.community_id && row.community_name && row.community_visibility ? {
      id: row.community_id,
      name: row.community_name,
      visibility: row.community_visibility,
    } : null,
    poll: null,
    quoted_post: row.quoted_id ? {
      id: row.quoted_id,
      content: row.quoted_content ?? '',
      image_url: row.quoted_image_url,
      username: row.quoted_username ?? '',
      display_name: row.quoted_display_name ?? '',
      avatar_url: row.quoted_avatar_url,
      avatar_color: row.quoted_avatar_color ?? '',
      avatar_initials: row.quoted_avatar_initials ?? '',
    } : null,
  }
}

export async function hydrateFeedPosts(
  db: Db,
  {
    items,
    userId,
  }: {
    items: Array<FeedPostHydrationMetrics | FeedHydrationSeed>
    userId: string | null
  },
) {
  if (items.length === 0) {
    return [] as Post[]
  }

  const postIds = items.map((item) => item.id)
  const metricsByPostId = new Map(items.map((item) => [item.id, item]))
  const rows = await db<FeedPostRow[]>`
    WITH target_posts AS (
      SELECT p.id,
             p.content,
             p.image_url,
             p.quoted_post_id,
             p.is_repost,
             p.original_post_id,
             p.created_at,
             p.user_id,
             p.likes_count,
             p.comments_count,
             p.reposts_count,
             p.bookmarks_count
      FROM posts p
      WHERE p.id IN ${db(postIds)}
        AND p.community_id IS NULL
        AND p.moderation_status = 'visible'
    ),
    my_likes AS (
      SELECT DISTINCT post_id
      FROM likes
      WHERE post_id IN (SELECT id FROM target_posts)
        ${userId ? db`AND user_id = ${userId}` : db`AND false`}
    ),
    my_reposts AS (
      SELECT DISTINCT post_id
      FROM reposts
      WHERE post_id IN (SELECT id FROM target_posts)
        ${userId ? db`AND user_id = ${userId}` : db`AND false`}
    ),
    my_bookmarks AS (
      SELECT DISTINCT post_id
      FROM bookmarks
      WHERE post_id IN (SELECT id FROM target_posts)
        ${userId ? db`AND user_id = ${userId}` : db`AND false`}
    )
    SELECT tp.id,
           tp.content,
           tp.image_url,
           tp.quoted_post_id,
           tp.is_repost,
           tp.original_post_id,
           tp.created_at,
           u.id as user_id,
           u.username,
           u.display_name,
           u.avatar_url,
           u.avatar_color,
           u.avatar_initials,
           qp.id as quoted_id,
           qp.content as quoted_content,
           qp.image_url as quoted_image_url,
           qu.username as quoted_username,
           qu.display_name as quoted_display_name,
           qu.avatar_url as quoted_avatar_url,
           qu.avatar_color as quoted_avatar_color,
           qu.avatar_initials as quoted_avatar_initials,
           tp.likes_count,
           tp.comments_count,
           tp.reposts_count,
           tp.bookmarks_count,
           ${userId ? db`(ml.post_id IS NOT NULL)` : db`false`} as liked,
           ${userId ? db`(mr.post_id IS NOT NULL)` : db`false`} as reposted,
           ${userId ? db`(mb.post_id IS NOT NULL)` : db`false`} as bookmarked
    FROM target_posts tp
    JOIN users u ON u.id = tp.user_id
    LEFT JOIN posts qp
      ON qp.id = tp.quoted_post_id
     AND qp.moderation_status = 'visible'
     AND qp.community_id IS NULL
     AND EXISTS (
       SELECT 1
       FROM users quoted_author
       WHERE quoted_author.id = qp.user_id
         AND (
           COALESCE(quoted_author.is_private, false) = false
           OR ${userId ? db`qp.user_id = ${userId}` : db`false`}
           OR ${userId ? db`
             EXISTS (
               SELECT 1
               FROM follows quoted_follow
               WHERE quoted_follow.follower_id = ${userId}
                 AND quoted_follow.following_id = qp.user_id
                 AND quoted_follow.status = 'accepted'
             )
           ` : db`false`}
         )
     )
    LEFT JOIN users qu ON qu.id = qp.user_id
    LEFT JOIN my_likes ml ON ml.post_id = tp.id
    LEFT JOIN my_reposts mr ON mr.post_id = tp.id
    LEFT JOIN my_bookmarks mb ON mb.post_id = tp.id
    WHERE (
      COALESCE(u.is_private, false) = false
      OR ${userId ? db`tp.user_id = ${userId}` : db`false`}
      OR ${userId ? db`
        EXISTS (
          SELECT 1
          FROM follows vf
          WHERE vf.follower_id = ${userId}
            AND vf.following_id = tp.user_id
            AND vf.status = 'accepted'
        )
      ` : db`false`}
    )
  `

  const rowsById = new Map(rows.map((row) => [row.id, row]))
  const basePosts = postIds.flatMap((postId) => {
    const row = rowsById.get(postId)
    const postMetrics = metricsByPostId.get(postId)

    if (!row || !postMetrics) {
      return []
    }

    return [normalizeBasePost(row, postMetrics)]
  })
  return basePosts
}
