import postgres from 'postgres'
import { encodeForYouCursor } from '@/lib/feed/cursor'
import type { ForYouCursor, ForYouFeedPage } from '@/lib/feed/types'
import { normalizePostRows } from '@/lib/post-row'

type Db = ReturnType<typeof postgres>

type LiteForYouRow = {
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
  from_followed: boolean | string | number
}

const DEFAULT_PAGE_SIZE = 15
const MIN_POOL_SIZE = 60

function toNumber(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return 0
}

function toBoolean(value: unknown) {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  if (typeof value === 'string') {
    return value === 'true' || value === 't' || value === '1'
  }
  return false
}

function roundScore(value: number) {
  return Math.round(value * 1000) / 1000
}

function computeLiteScore(row: LiteForYouRow, snapshotAt: string, viewerUserId: string | null) {
  const ageMs = Math.max(0, new Date(snapshotAt).getTime() - new Date(row.created_at).getTime())
  const ageHours = ageMs / (1000 * 60 * 60)
  const freshnessScore = Math.max(0, 18 - ageHours / 6)
  const engagementScore =
    Math.sqrt(Math.max(0, toNumber(row.likes_count))) * 1.15 +
    Math.sqrt(Math.max(0, toNumber(row.comments_count))) * 2.4 +
    Math.sqrt(Math.max(0, toNumber(row.reposts_count))) * 2.1 +
    Math.sqrt(Math.max(0, toNumber(row.bookmarks_count))) * 2.6
  const followedBoost = toBoolean(row.from_followed) ? 6 : 0
  const selfPenalty = viewerUserId && row.user_id === viewerUserId ? 3 : 0

  return roundScore(freshnessScore + engagementScore + followedBoost - selfPenalty)
}

export async function loadForYouFeedPage(
  db: Db,
  {
    userId,
    cursor,
    pageSize = DEFAULT_PAGE_SIZE,
  }: {
    userId: string | null
    cursor: ForYouCursor | null
    pageSize?: number
  },
): Promise<ForYouFeedPage> {
  const snapshotAt = cursor?.snapshotAt ?? new Date().toISOString()
  const poolLimit = Math.max(pageSize * 4, MIN_POOL_SIZE)

  const rows = await db<LiteForYouRow[]>`
    WITH candidate_posts AS (
      SELECT p.id,
             p.content,
             p.image_url,
             p.quoted_post_id,
             p.is_repost,
             p.original_post_id,
             p.created_at,
             p.likes_count,
             p.comments_count,
             p.reposts_count,
             p.bookmarks_count,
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
             ${userId ? db`
               EXISTS (
                 SELECT 1
                 FROM follows f
                 WHERE f.follower_id = ${userId}
                   AND f.following_id = p.user_id
                   AND f.status = 'accepted'
               )
             ` : db`false`} as from_followed
      FROM posts p
      JOIN users u ON u.id = p.user_id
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
      WHERE p.created_at <= ${snapshotAt}
        AND p.community_id IS NULL
        AND p.moderation_status = 'visible'
        AND (
          COALESCE(u.is_private, false) = false
          OR ${userId ? db`p.user_id = ${userId}` : db`false`}
          OR ${userId ? db`
            EXISTS (
              SELECT 1
              FROM follows vf
              WHERE vf.follower_id = ${userId}
                AND vf.following_id = p.user_id
                AND vf.status = 'accepted'
            )
          ` : db`false`}
        )
        ${cursor ? db`
          AND (
            p.created_at < ${cursor.createdAt}
            OR (p.created_at = ${cursor.createdAt} AND p.id < ${cursor.id})
          )
        ` : db``}
        ${userId ? db`
          AND NOT EXISTS (
            SELECT 1
            FROM post_events pe
            WHERE pe.user_id = ${userId}
              AND pe.post_id = p.id
              AND pe.event_type = 'hide_post'
          )
        ` : db``}
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ${poolLimit}
    ),
    my_likes AS (
      SELECT DISTINCT post_id
      FROM likes
      WHERE post_id IN (SELECT id FROM candidate_posts)
        ${userId ? db`AND user_id = ${userId}` : db`AND false`}
    ),
    my_reposts AS (
      SELECT DISTINCT post_id
      FROM reposts
      WHERE post_id IN (SELECT id FROM candidate_posts)
        ${userId ? db`AND user_id = ${userId}` : db`AND false`}
    ),
    my_bookmarks AS (
      SELECT DISTINCT post_id
      FROM bookmarks
      WHERE post_id IN (SELECT id FROM candidate_posts)
        ${userId ? db`AND user_id = ${userId}` : db`AND false`}
    )
    SELECT cp.*,
           ${userId ? db`(ml.post_id IS NOT NULL)` : db`false`} as liked,
           ${userId ? db`(mr.post_id IS NOT NULL)` : db`false`} as reposted,
           ${userId ? db`(mb.post_id IS NOT NULL)` : db`false`} as bookmarked
    FROM candidate_posts cp
    LEFT JOIN my_likes ml ON ml.post_id = cp.id
    LEFT JOIN my_reposts mr ON mr.post_id = cp.id
    LEFT JOIN my_bookmarks mb ON mb.post_id = cp.id
  `

  const normalized = normalizePostRows(rows as Array<Record<string, unknown>>)
  const scoreById = new Map(rows.map((row) => [
    row.id,
    computeLiteScore(row, snapshotAt, userId),
  ]))

  const ranked = normalized
    .map((post) => ({
      post,
      score: scoreById.get(post.id) ?? 0,
    }))
    .sort((left, right) => {
      if (left.score !== right.score) {
        return right.score - left.score
      }

      if (left.post.created_at !== right.post.created_at) {
        return left.post.created_at < right.post.created_at ? 1 : -1
      }

      return left.post.id < right.post.id ? 1 : -1
    })

  const visible = ranked.slice(0, pageSize)
  const lastVisible = visible.at(-1)
  const nextCursor =
    ranked.length > pageSize && lastVisible
      ? encodeForYouCursor({
          snapshotAt,
          score: lastVisible.score,
          createdAt: lastVisible.post.created_at,
          id: lastVisible.post.id,
        })
      : null

  return {
    posts: visible.map((entry) => ({
      ...entry.post,
      poll: null,
    })),
    nextCursor,
  }
}
