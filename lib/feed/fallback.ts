import postgres from 'postgres'
import { toBool, toInt } from '@/lib/normalize'
import { encodeForYouCursor } from '@/lib/feed/cursor'
import { diversifyRankedCandidates } from '@/lib/feed/diversify'
import { compareRankedFeedCandidates, rankFeedCandidate } from '@/lib/feed/ranking'
import type { FeedCandidate, ForYouCursor, ForYouFeedPage, RankedFeedCandidate } from '@/lib/feed/types'
import type { Post } from '@/lib/types'

type Db = ReturnType<typeof postgres>

type FallbackRow = {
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
}

const FALLBACK_LOOKBACK_DAYS = 14

function subtractDays(timestamp: string, days: number) {
  const date = new Date(timestamp)
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString()
}

function toFallbackCandidate(
  row: FallbackRow,
  followedAuthorIds: Set<string>,
): FeedCandidate {
  return {
    id: row.id,
    userId: row.user_id,
    createdAt: row.created_at,
    isRepost: row.is_repost,
    originalPostId: row.original_post_id,
    likesCount: toInt(row.likes_count),
    commentsCount: toInt(row.comments_count),
    repostsCount: toInt(row.reposts_count),
    bookmarksCount: toInt(row.bookmarks_count),
    bucketSources: ['high_quality'],
    isFollowedAuthor: followedAuthorIds.has(row.user_id),
    viewerAuthorSignals: {
      likes: 0,
      comments: 0,
      reposts: 0,
      bookmarks: 0,
    },
  }
}

function toPost(row: FallbackRow): Post {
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
    likes_count: toInt(row.likes_count),
    comments_count: toInt(row.comments_count),
    reposts_count: toInt(row.reposts_count),
    bookmarks_count: toInt(row.bookmarks_count),
    liked: toBool(row.liked),
    reposted: toBool(row.reposted),
    bookmarked: toBool(row.bookmarked),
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

function filterAfterCursor(candidates: RankedFeedCandidate[], cursor: ForYouCursor | null) {
  if (!cursor) {
    return candidates
  }

  return candidates.filter((candidate) => compareRankedFeedCandidates(candidate, cursor) > 0)
}

export async function loadForYouFallbackPage(
  db: Db,
  {
    userId,
    cursor,
    pageSize,
  }: {
    userId: string | null
    cursor: ForYouCursor | null
    pageSize: number
  },
): Promise<ForYouFeedPage> {
  const snapshotAt = cursor?.snapshotAt ?? new Date().toISOString()
  const recentStart = subtractDays(snapshotAt, FALLBACK_LOOKBACK_DAYS)

  const followedRows = userId
    ? await db<{ following_id: string }[]>`
        SELECT following_id
        FROM follows
        WHERE follower_id = ${userId}
      `
    : []

  const followedAuthorIds = new Set(followedRows.map((row) => row.following_id))
  const poolLimit = Math.max(pageSize * 3, 45)

  const rows = await db<FallbackRow[]>`
    WITH base_pool AS (
      SELECT p.id,
             p.content,
             p.image_url,
             p.quoted_post_id,
             p.is_repost,
             p.original_post_id,
             p.created_at,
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
             qu.avatar_initials as quoted_avatar_initials
      FROM posts p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN posts qp ON qp.id = p.quoted_post_id
      LEFT JOIN users qu ON qu.id = qp.user_id
      WHERE p.created_at >= ${recentStart}
        AND p.created_at <= ${snapshotAt}
        ${userId ? db`AND p.user_id <> ${userId}` : db``}
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ${poolLimit}
    ),
    like_counts AS (
      SELECT post_id, COUNT(*) as likes_count
      FROM likes
      WHERE post_id IN (SELECT id FROM base_pool)
      GROUP BY post_id
    ),
    comment_counts AS (
      SELECT post_id, COUNT(*) as comments_count
      FROM comments
      WHERE post_id IN (SELECT id FROM base_pool)
      GROUP BY post_id
    ),
    repost_counts AS (
      SELECT post_id, COUNT(*) as reposts_count
      FROM reposts
      WHERE post_id IN (SELECT id FROM base_pool)
      GROUP BY post_id
    ),
    my_likes AS (
      SELECT DISTINCT post_id
      FROM likes
      WHERE post_id IN (SELECT id FROM base_pool)
        ${userId ? db`AND user_id = ${userId}` : db`AND false`}
    ),
    my_reposts AS (
      SELECT DISTINCT post_id
      FROM reposts
      WHERE post_id IN (SELECT id FROM base_pool)
        ${userId ? db`AND user_id = ${userId}` : db`AND false`}
    ),
    my_bookmarks AS (
      SELECT DISTINCT post_id
      FROM bookmarks
      WHERE post_id IN (SELECT id FROM base_pool)
        ${userId ? db`AND user_id = ${userId}` : db`AND false`}
    )
    SELECT bp.*,
           COALESCE(lc.likes_count, 0) as likes_count,
           COALESCE(cc.comments_count, 0) as comments_count,
           COALESCE(rc.reposts_count, 0) as reposts_count,
           0 as bookmarks_count,
           ${userId ? db`(ml.post_id IS NOT NULL)` : db`false`} as liked,
           ${userId ? db`(mr.post_id IS NOT NULL)` : db`false`} as reposted,
           ${userId ? db`(mb.post_id IS NOT NULL)` : db`false`} as bookmarked
    FROM base_pool bp
    LEFT JOIN like_counts lc ON lc.post_id = bp.id
    LEFT JOIN comment_counts cc ON cc.post_id = bp.id
    LEFT JOIN repost_counts rc ON rc.post_id = bp.id
    LEFT JOIN my_likes ml ON ml.post_id = bp.id
    LEFT JOIN my_reposts mr ON mr.post_id = bp.id
    LEFT JOIN my_bookmarks mb ON mb.post_id = bp.id
  `

  const rowsById = new Map(rows.map((row) => [row.id, row]))
  const ranked = rows
    .map((row) => rankFeedCandidate(toFallbackCandidate(row, followedAuthorIds), snapshotAt))
    .sort(compareRankedFeedCandidates)

  const diversified = diversifyRankedCandidates(ranked)
  const pageCandidates = filterAfterCursor(diversified, cursor).slice(0, pageSize + 1)
  const visibleCandidates = pageCandidates.slice(0, pageSize)
  const visibleRows = visibleCandidates.flatMap((candidate) => {
    const row = rowsById.get(candidate.id)
    return row ? [row] : []
  })
  const posts = visibleRows.map(toPost)
  const lastVisibleCandidate = visibleCandidates.at(-1)
  const nextCursor =
    pageCandidates.length > pageSize && lastVisibleCandidate
      ? encodeForYouCursor({
          snapshotAt,
          score: lastVisibleCandidate.score,
          createdAt: lastVisibleCandidate.createdAt,
          id: lastVisibleCandidate.id,
        })
      : null

  return {
    posts,
    nextCursor,
  }
}
