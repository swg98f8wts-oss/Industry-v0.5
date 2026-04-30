import postgres from 'postgres'
import { withIsolatedDbRetry } from '@/lib/db'
import { toInt } from '@/lib/normalize'
import { selectRecentBackfillCandidates } from '@/lib/feed/recent-backfill'
import type { CandidateBucket, FeedCandidate, FeedCandidateMetrics, ViewerAuthorSignals } from '@/lib/feed/types'

type Db = ReturnType<typeof postgres>

const PERSONALIZATION_LOOKBACK_DAYS = 90
const RECENT_POOL_LOOKBACK_DAYS = PERSONALIZATION_LOOKBACK_DAYS
const FOLLOWED_BUCKET_DAYS = 7
const PERSONALIZED_BUCKET_DAYS = 14
const HIGH_QUALITY_BUCKET_DAYS = 7
const EXPLORATION_BUCKET_DAYS = 3
const MINIMUM_RANKED_CANDIDATE_MULTIPLIER = 2
const MINIMUM_RANKED_CANDIDATE_FLOOR = 18

type ViewerAuthorSignalRow = {
  author_id: string
  likes: number | string
  comments: number | string
  reposts: number | string
  bookmarks: number | string
}

type CandidateBaseRow = {
  id: string
  user_id: string
  created_at: string
  is_repost: boolean
  original_post_id: string | null
  likes_count: number | string
  comments_count: number | string
  reposts_count: number | string
  bookmarks_count: number | string
}

function isForYouDebugEnabled() {
  return process.env.NODE_ENV !== 'production'
    || process.env.DEBUG_FOR_YOU === 'true'
}

function logForYouDebug(stage: string, payload?: Record<string, unknown>) {
  if (!isForYouDebugEnabled()) {
    return
  }

  console.info('[for-you]', stage, payload ?? {})
}

function subtractDays(timestamp: string, days: number) {
  const date = new Date(timestamp)
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString()
}

function getHighQualityBucketScore(candidate: FeedCandidateMetrics) {
  return candidate.likesCount * 1 +
    candidate.commentsCount * 4 +
    candidate.repostsCount * 3 +
    candidate.bookmarksCount * 4.5
}

function attachCountsToCandidateRows(rows: CandidateBaseRow[]) {
  if (rows.length === 0) {
    return [] as FeedCandidateMetrics[]
  }

  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    createdAt: row.created_at,
    isRepost: row.is_repost,
    originalPostId: row.original_post_id,
    likesCount: toInt(row.likes_count),
    commentsCount: toInt(row.comments_count),
    repostsCount: toInt(row.reposts_count),
    bookmarksCount: toInt(row.bookmarks_count),
  }))
}

function mergeBucketCandidates(
  bucket: CandidateBucket,
  metrics: FeedCandidateMetrics[],
  followedAuthorIds: Set<string>,
  viewerSignals: Map<string, ViewerAuthorSignals>,
  merged: Map<string, FeedCandidate>,
) {
  for (const candidate of metrics) {
    const existing = merged.get(candidate.id)
    if (existing) {
      if (!existing.bucketSources.includes(bucket)) {
        existing.bucketSources.push(bucket)
      }
      continue
    }

    merged.set(candidate.id, {
      ...candidate,
      bucketSources: [bucket],
      isFollowedAuthor: followedAuthorIds.has(candidate.userId),
      viewerAuthorSignals: viewerSignals.get(candidate.userId) ?? {
        likes: 0,
        comments: 0,
        reposts: 0,
        bookmarks: 0,
      },
      viewerImplicitAuthorSignals: {
        impressions: 0,
        view2s: 0,
        view5s: 0,
        openComments: 0,
        openProfile: 0,
        openPost: 0,
        hidePost: 0,
      },
      viewerInterestAuthorScore: 0,
      viewerInterestTagScore: 0,
      viewerSecondDegreeSignals: {
        likedByFollowed: 0,
        repostedByFollowed: 0,
      },
    })
  }
}

async function loadFollowedAuthorIds(db: Db, userId: string | null) {
  if (!userId) {
    return [] as string[]
  }

  const rows = await db<{ following_id: string }[]>`
    SELECT following_id
    FROM follows
    WHERE follower_id = ${userId}
      AND status = 'accepted'
  `

  return rows.map((row) => row.following_id)
}

async function loadViewerAuthorSignals(
  db: Db,
  userId: string | null,
  snapshotAt: string,
  authorIds?: string[],
) {
  const signals = new Map<string, ViewerAuthorSignals>()

  if (!userId) {
    return signals
  }

  if (authorIds && authorIds.length === 0) {
    return signals
  }

  const lookbackStart = subtractDays(snapshotAt, PERSONALIZATION_LOOKBACK_DAYS)
  const rows = await db<ViewerAuthorSignalRow[]>`
    SELECT author_id,
           SUM(likes) as likes,
           SUM(comments) as comments,
           SUM(reposts) as reposts,
           SUM(bookmarks) as bookmarks
    FROM (
      SELECT p.user_id as author_id, 1 as likes, 0 as comments, 0 as reposts, 0 as bookmarks
      FROM likes l
      JOIN posts p ON p.id = l.post_id
      WHERE l.user_id = ${userId}
        AND l.created_at >= ${lookbackStart}
        AND l.created_at <= ${snapshotAt}
        AND p.community_id IS NULL
        AND p.moderation_status = 'visible'
        AND p.user_id <> ${userId}
        ${authorIds && authorIds.length > 0 ? db`AND p.user_id IN ${db(authorIds)}` : db``}

      UNION ALL

      SELECT p.user_id as author_id, 0 as likes, 1 as comments, 0 as reposts, 0 as bookmarks
      FROM comments c
      JOIN posts p ON p.id = c.post_id
      WHERE c.user_id = ${userId}
        AND c.created_at >= ${lookbackStart}
        AND c.created_at <= ${snapshotAt}
        AND p.community_id IS NULL
        AND p.moderation_status = 'visible'
        AND p.user_id <> ${userId}
        ${authorIds && authorIds.length > 0 ? db`AND p.user_id IN ${db(authorIds)}` : db``}

      UNION ALL

      SELECT p.user_id as author_id, 0 as likes, 0 as comments, 1 as reposts, 0 as bookmarks
      FROM reposts r
      JOIN posts p ON p.id = r.post_id
      WHERE r.user_id = ${userId}
        AND r.created_at >= ${lookbackStart}
        AND r.created_at <= ${snapshotAt}
        AND p.community_id IS NULL
        AND p.moderation_status = 'visible'
        AND p.user_id <> ${userId}
        ${authorIds && authorIds.length > 0 ? db`AND p.user_id IN ${db(authorIds)}` : db``}

      UNION ALL

      SELECT p.user_id as author_id, 0 as likes, 0 as comments, 0 as reposts, 1 as bookmarks
      FROM bookmarks b
      JOIN posts p ON p.id = b.post_id
      WHERE b.user_id = ${userId}
        AND b.created_at >= ${lookbackStart}
        AND b.created_at <= ${snapshotAt}
        AND p.community_id IS NULL
        AND p.moderation_status = 'visible'
        AND p.user_id <> ${userId}
        ${authorIds && authorIds.length > 0 ? db`AND p.user_id IN ${db(authorIds)}` : db``}
    ) author_events
    GROUP BY author_id
  `

  for (const row of rows) {
    signals.set(row.author_id, {
      likes: toInt(row.likes),
      comments: toInt(row.comments),
      reposts: toInt(row.reposts),
      bookmarks: toInt(row.bookmarks),
    })
  }

  return signals
}

function compareByCreatedAtDesc(a: FeedCandidateMetrics, b: FeedCandidateMetrics) {
  if (a.createdAt !== b.createdAt) {
    return a.createdAt < b.createdAt ? 1 : -1
  }

  return a.id < b.id ? 1 : -1
}

function isWithinDays(createdAt: string, snapshotAt: string, days: number) {
  return createdAt >= subtractDays(snapshotAt, days)
}

async function loadRecentCandidatePool(
  db: Db,
  {
    snapshotAt,
    userId,
    followedAuthorIds,
    limit,
  }: {
    snapshotAt: string
    userId: string | null
    followedAuthorIds: string[]
    limit: number
  },
) {
  const recentStart = subtractDays(snapshotAt, RECENT_POOL_LOOKBACK_DAYS)
  const rows = await db<CandidateBaseRow[]>`
    SELECT p.id,
           p.user_id,
           p.created_at,
           p.is_repost,
           p.original_post_id,
           p.likes_count,
           p.comments_count,
           p.reposts_count,
           p.bookmarks_count
    FROM posts p
    JOIN users u ON u.id = p.user_id
    WHERE p.created_at >= ${recentStart}
      AND p.created_at <= ${snapshotAt}
      AND p.community_id IS NULL
      AND p.moderation_status = 'visible'
      AND (
        COALESCE(u.is_private, false) = false
        OR ${userId ? db`p.user_id = ${userId}` : db`false`}
        OR ${
          followedAuthorIds.length > 0
            ? db`p.user_id IN ${db(followedAuthorIds)}`
            : db`false`
        }
      )
      ${userId ? db`AND p.user_id <> ${userId}` : db``}
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT ${limit}
  `

  return attachCountsToCandidateRows(rows)
}

async function loadHiddenPostIds(
  db: Db,
  {
    userId,
    postIds,
  }: {
    userId: string | null
    postIds: string[]
  },
) {
  if (!userId || postIds.length === 0) {
    return new Set<string>()
  }

  const rows = await db<{ post_id: string, event_type: string }[]>`
    SELECT DISTINCT post_id, event_type
    FROM post_events
    WHERE user_id = ${userId}
      AND post_id IN ${db(postIds)}
  `

  return new Set(
    rows
      .filter((row) => row.event_type === 'hide_post')
      .map((row) => row.post_id),
  )
}

export async function loadForYouCandidates(
  db: Db,
  {
    userId,
    snapshotAt,
    pageSize,
  }: {
    userId: string | null
    snapshotAt: string
    pageSize: number
  },
) {
  const startedAt = Date.now()
  const followedAuthorIds = await loadFollowedAuthorIds(db, userId)
  logForYouDebug('followed-authors.loaded', {
    ms: Date.now() - startedAt,
    count: followedAuthorIds.length,
    userId,
  })
  const followedAuthorSet = new Set(followedAuthorIds)
  const followedLimit = Math.max(pageSize * 2, 30)
  const personalizedLimit = Math.max(pageSize * 2, 30)
  const highQualityLimit = Math.max(pageSize * 3, 45)
  const explorationLimit = Math.max(pageSize, 15)
  const poolLimit = Math.max(pageSize * 8, 120)
  let recentPool = await loadRecentCandidatePool(db, {
    snapshotAt,
    userId,
    followedAuthorIds,
    limit: poolLimit,
  })
  logForYouDebug('recent-pool.loaded', {
    ms: Date.now() - startedAt,
    count: recentPool.length,
    limit: poolLimit,
    userId,
  })

  const hiddenPostIds = await withIsolatedDbRetry((isolatedDb) => loadHiddenPostIds(isolatedDb, {
    userId,
    postIds: recentPool.map((candidate) => candidate.id),
  }))
  logForYouDebug('hidden-posts.loaded', {
    ms: Date.now() - startedAt,
    count: hiddenPostIds.size,
    userId,
  })

  if (hiddenPostIds.size > 0) {
    recentPool = recentPool.filter((candidate) => !hiddenPostIds.has(candidate.id))
  }

  let viewerSignals = new Map<string, ViewerAuthorSignals>()
  const candidateAuthorIds = [...new Set(recentPool.map((candidate) => candidate.userId))]

  try {
    viewerSignals = await withIsolatedDbRetry((isolatedDb) =>
      loadViewerAuthorSignals(isolatedDb, userId, snapshotAt, candidateAuthorIds),
    )
    logForYouDebug('viewer-signals.loaded', {
      ms: Date.now() - startedAt,
      count: viewerSignals.size,
      candidateAuthors: candidateAuthorIds.length,
      userId,
    })
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn('For You personalization fallback:', error)
    }
  }

  const personalizedAuthorIds = [...viewerSignals.keys()].filter((authorId) => !followedAuthorSet.has(authorId))

  const followed = recentPool
    .filter((candidate) =>
      followedAuthorSet.has(candidate.userId) &&
      isWithinDays(candidate.createdAt, snapshotAt, FOLLOWED_BUCKET_DAYS),
    )
    .sort(compareByCreatedAtDesc)
    .slice(0, followedLimit)

  const personalized = recentPool
    .filter((candidate) =>
      personalizedAuthorIds.includes(candidate.userId) &&
      isWithinDays(candidate.createdAt, snapshotAt, PERSONALIZED_BUCKET_DAYS),
    )
    .sort(compareByCreatedAtDesc)
    .slice(0, personalizedLimit)

  const highQuality = recentPool
    .filter((candidate) =>
      !followedAuthorSet.has(candidate.userId) &&
      isWithinDays(candidate.createdAt, snapshotAt, HIGH_QUALITY_BUCKET_DAYS) &&
      (candidate.likesCount + candidate.commentsCount + candidate.repostsCount + candidate.bookmarksCount > 0),
    )
    .sort((a, b) => {
      const scoreDiff = getHighQualityBucketScore(b) - getHighQualityBucketScore(a)
      if (scoreDiff !== 0) {
        return scoreDiff
      }

      return compareByCreatedAtDesc(a, b)
    })
    .slice(0, highQualityLimit)

  const explorationExcludedAuthors = new Set([...followedAuthorIds, ...personalizedAuthorIds])
  const exploration = recentPool
    .filter((candidate) =>
      !explorationExcludedAuthors.has(candidate.userId) &&
      isWithinDays(candidate.createdAt, snapshotAt, EXPLORATION_BUCKET_DAYS),
    )
    .sort(compareByCreatedAtDesc)
    .slice(0, explorationLimit)

  const merged = new Map<string, FeedCandidate>()
  mergeBucketCandidates('followed', followed, followedAuthorSet, viewerSignals, merged)
  mergeBucketCandidates('personalized', personalized, followedAuthorSet, viewerSignals, merged)
  mergeBucketCandidates('high_quality', highQuality, followedAuthorSet, viewerSignals, merged)
  mergeBucketCandidates('exploration', exploration, followedAuthorSet, viewerSignals, merged)

  const minimumRankedCandidateCount = Math.max(
    pageSize * MINIMUM_RANKED_CANDIDATE_MULTIPLIER,
    MINIMUM_RANKED_CANDIDATE_FLOOR,
  )
  const recentBackfill = selectRecentBackfillCandidates(
    recentPool,
    merged.keys(),
    minimumRankedCandidateCount,
  )
  mergeBucketCandidates('recent_backfill', recentBackfill, followedAuthorSet, viewerSignals, merged)

  if (merged.size === 0 && recentPool.length > 0) {
    mergeBucketCandidates(
      'exploration',
      recentPool
        .slice()
        .sort(compareByCreatedAtDesc)
        .slice(0, Math.max(pageSize * 3, 30)),
      followedAuthorSet,
      viewerSignals,
      merged,
    )
  }

  logForYouDebug('candidates.merged', {
    ms: Date.now() - startedAt,
    merged: merged.size,
    followed: followed.length,
    personalized: personalized.length,
    highQuality: highQuality.length,
    exploration: exploration.length,
    userId,
  })

  return [...merged.values()]
}
