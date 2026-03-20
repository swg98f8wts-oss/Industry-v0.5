import postgres from 'postgres'
import { toInt } from '@/lib/normalize'
import { encodeForYouCursor } from '@/lib/feed/cursor'
import { diversifyRankedCandidates } from '@/lib/feed/diversify'
import {
  createEmptyViewerImplicitAuthorSignals,
  loadViewerImplicitAuthorSignals,
} from '@/lib/feed/implicit-signals'
import { compareRankedFeedCandidates, rankFeedCandidate } from '@/lib/feed/ranking'
import type {
  FeedCandidate,
  FeedPostHydrationMetrics,
  ForYouCursor,
  ForYouFeedMetricsPage,
  RankedFeedCandidate,
  ViewerImplicitAuthorSignals,
} from '@/lib/feed/types'

type Db = ReturnType<typeof postgres>

type FallbackRow = {
  id: string
  is_repost: boolean
  original_post_id: string | null
  created_at: string
  user_id: string
  likes_count: number | string
  comments_count: number | string
  reposts_count: number | string
  bookmarks_count: number | string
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
  viewerImplicitSignalsByAuthor: Map<string, ViewerImplicitAuthorSignals>,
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
    viewerImplicitAuthorSignals:
      viewerImplicitSignalsByAuthor.get(row.user_id) ?? createEmptyViewerImplicitAuthorSignals(),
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
): Promise<ForYouFeedMetricsPage> {
  const snapshotAt = cursor?.snapshotAt ?? new Date().toISOString()
  const recentStart = subtractDays(snapshotAt, FALLBACK_LOOKBACK_DAYS)
  const poolLimit = Math.max(pageSize * 3, 45)
  const [followedRows, rows] = await Promise.all([
    userId
      ? db<{ following_id: string }[]>`
          SELECT following_id
          FROM follows
          WHERE follower_id = ${userId}
        `
      : Promise.resolve([] as { following_id: string }[]),
    db<FallbackRow[]>`
      SELECT p.id,
             p.user_id,
             p.created_at,
             p.is_repost,
             p.original_post_id,
             (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) as likes_count,
             (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) as comments_count,
             (SELECT COUNT(*) FROM reposts r WHERE r.post_id = p.id) as reposts_count,
             0 as bookmarks_count
      FROM posts p
      WHERE p.created_at >= ${recentStart}
        AND p.created_at <= ${snapshotAt}
        ${userId ? db`AND p.user_id <> ${userId}` : db``}
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ${poolLimit}
    `,
  ])

  const followedAuthorIds = new Set(followedRows.map((row) => row.following_id))
  const candidateAuthorIds = [...new Set(rows.map((row) => row.user_id))]
  let viewerImplicitSignalsByAuthor = new Map<string, ViewerImplicitAuthorSignals>()

  if (userId && candidateAuthorIds.length > 0) {
    try {
      viewerImplicitSignalsByAuthor = await loadViewerImplicitAuthorSignals(db, {
        userId,
        authorIds: candidateAuthorIds,
        snapshotAt,
      })
    } catch (error) {
      console.error('For You implicit signals load error:', error)
    }
  }

  const ranked = rows
    .map((row) =>
      rankFeedCandidate(
        toFallbackCandidate(row, followedAuthorIds, viewerImplicitSignalsByAuthor),
        snapshotAt,
      ),
    )
    .sort(compareRankedFeedCandidates)

  const diversified = diversifyRankedCandidates(ranked)
  const pageCandidates = filterAfterCursor(diversified, cursor).slice(0, pageSize + 1)
  const visibleCandidates = pageCandidates.slice(0, pageSize)
  const metrics: FeedPostHydrationMetrics[] = visibleCandidates.map((candidate) => ({
    id: candidate.id,
    likesCount: candidate.likesCount,
    commentsCount: candidate.commentsCount,
    repostsCount: candidate.repostsCount,
    bookmarksCount: candidate.bookmarksCount,
  }))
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
    metrics,
    nextCursor,
  }
}
