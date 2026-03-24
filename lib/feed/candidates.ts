import postgres from 'postgres'
import { toInt } from '@/lib/normalize'
import type { CandidateBucket, FeedCandidate, FeedCandidateMetrics, ViewerAuthorSignals } from '@/lib/feed/types'

type Db = ReturnType<typeof postgres>

const PERSONALIZATION_LOOKBACK_DAYS = 90
const FOLLOWED_BUCKET_DAYS = 7
const PERSONALIZED_BUCKET_DAYS = 14
const HIGH_QUALITY_BUCKET_DAYS = 7
const EXPLORATION_BUCKET_DAYS = 3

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
}

type CandidateCountRow = {
  post_id: string
  count: number | string
}

type CandidateCountSource = 'likes' | 'comments' | 'reposts' | 'bookmarks'

type CandidateCountUnionRow = CandidateCountRow & {
  source: CandidateCountSource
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

async function loadCountMaps(db: Db, postIds: string[]) {
  if (postIds.length === 0) {
    return {
      likes: new Map<string, number>(),
      comments: new Map<string, number>(),
      reposts: new Map<string, number>(),
      bookmarks: new Map<string, number>(),
    }
  }

  const rows = await db<CandidateCountUnionRow[]>`
    SELECT 'likes'::text as source, post_id, COUNT(*) as count
    FROM likes
    WHERE post_id IN ${db(postIds)}
    GROUP BY post_id

    UNION ALL

    SELECT 'comments'::text as source, post_id, COUNT(*) as count
    FROM comments
    WHERE post_id IN ${db(postIds)}
    GROUP BY post_id

    UNION ALL

    SELECT 'reposts'::text as source, post_id, COUNT(*) as count
    FROM reposts
    WHERE post_id IN ${db(postIds)}
    GROUP BY post_id

    UNION ALL

    SELECT 'bookmarks'::text as source, post_id, COUNT(*) as count
    FROM bookmarks
    WHERE post_id IN ${db(postIds)}
    GROUP BY post_id
  `

  const maps = {
    likes: new Map<string, number>(),
    comments: new Map<string, number>(),
    reposts: new Map<string, number>(),
    bookmarks: new Map<string, number>(),
  }

  for (const row of rows) {
    maps[row.source].set(row.post_id, toInt(row.count))
  }

  return maps
}

async function attachCountsToCandidateRows(db: Db, rows: CandidateBaseRow[]) {
  if (rows.length === 0) {
    return [] as FeedCandidateMetrics[]
  }

  const postIds = rows.map((row) => row.id)
  const { likes, comments, reposts, bookmarks } = await loadCountMaps(db, postIds)

  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    createdAt: row.created_at,
    isRepost: row.is_repost,
    originalPostId: row.original_post_id,
    likesCount: likes.get(row.id) ?? 0,
    commentsCount: comments.get(row.id) ?? 0,
    repostsCount: reposts.get(row.id) ?? 0,
    bookmarksCount: bookmarks.get(row.id) ?? 0,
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
  `

  return rows.map((row) => row.following_id)
}

async function loadViewerAuthorSignals(db: Db, userId: string | null, snapshotAt: string) {
  const signals = new Map<string, ViewerAuthorSignals>()

  if (!userId) {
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
        AND p.user_id <> ${userId}

      UNION ALL

      SELECT p.user_id as author_id, 0 as likes, 1 as comments, 0 as reposts, 0 as bookmarks
      FROM comments c
      JOIN posts p ON p.id = c.post_id
      WHERE c.user_id = ${userId}
        AND c.created_at >= ${lookbackStart}
        AND c.created_at <= ${snapshotAt}
        AND p.user_id <> ${userId}

      UNION ALL

      SELECT p.user_id as author_id, 0 as likes, 0 as comments, 1 as reposts, 0 as bookmarks
      FROM reposts r
      JOIN posts p ON p.id = r.post_id
      WHERE r.user_id = ${userId}
        AND r.created_at >= ${lookbackStart}
        AND r.created_at <= ${snapshotAt}
        AND p.user_id <> ${userId}

      UNION ALL

      SELECT p.user_id as author_id, 0 as likes, 0 as comments, 0 as reposts, 1 as bookmarks
      FROM bookmarks b
      JOIN posts p ON p.id = b.post_id
      WHERE b.user_id = ${userId}
        AND b.created_at >= ${lookbackStart}
        AND b.created_at <= ${snapshotAt}
        AND p.user_id <> ${userId}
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
    limit,
  }: {
    snapshotAt: string
    userId: string | null
    limit: number
  },
) {
  const recentStart = subtractDays(snapshotAt, PERSONALIZED_BUCKET_DAYS)
  const rows = await db<CandidateBaseRow[]>`
    SELECT p.id,
           p.user_id,
           p.created_at,
           p.is_repost,
           p.original_post_id
    FROM posts p
    WHERE p.created_at >= ${recentStart}
      AND p.created_at <= ${snapshotAt}
      ${userId ? db`AND p.user_id <> ${userId}` : db``}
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
    LIMIT ${limit}
  `

  return attachCountsToCandidateRows(db, rows)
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
  const followedAuthorIds = await loadFollowedAuthorIds(db, userId)
  let viewerSignals = new Map<string, ViewerAuthorSignals>()

  try {
    viewerSignals = await loadViewerAuthorSignals(db, userId, snapshotAt)
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn('For You personalization fallback:', error)
    }
  }

  const followedAuthorSet = new Set(followedAuthorIds)
  const personalizedAuthorIds = [...viewerSignals.keys()].filter((authorId) => !followedAuthorSet.has(authorId))
  const followedLimit = Math.max(pageSize * 2, 30)
  const personalizedLimit = Math.max(pageSize * 2, 30)
  const highQualityLimit = Math.max(pageSize * 3, 45)
  const explorationLimit = Math.max(pageSize, 15)
  const poolLimit = Math.max(pageSize * 8, 120)
  const recentPool = await loadRecentCandidatePool(db, {
    snapshotAt,
    userId,
    limit: poolLimit,
  })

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

  return [...merged.values()]
}
