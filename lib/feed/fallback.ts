import postgres from 'postgres'
import { withDbRetry } from '@/lib/db'
import { toInt } from '@/lib/normalize'
import { encodeForYouCursor } from '@/lib/feed/cursor'
import { diversifyRankedCandidates } from '@/lib/feed/diversify'
import { createEmptyViewerImplicitAuthorSignals } from '@/lib/feed/implicit-signals'
import {
  createEmptyViewerAuthorInterestProfile,
  createEmptyViewerInterestProfile,
  createEmptyViewerTagInterestProfile,
  loadViewerAuthorInterestProfile,
  loadViewerTagInterestProfile,
} from '@/lib/feed/interest-profile'
import {
  compareRankedFeedCandidates,
  computeAffinityBoost,
  rankFeedCandidate,
} from '@/lib/feed/ranking'
import type {
  CandidateBucket,
  FeedCandidate,
  FeedPostHydrationMetrics,
  ForYouCursor,
  ForYouFeedMetricsPage,
  RankedFeedCandidate,
  ViewerImplicitAuthorSignals,
  ViewerSecondDegreeSignals,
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

type PostTagRow = {
  post_id: string
  tag: string
}

type SecondDegreeSocialProofRow = {
  post_id: string
  liked_by_followed: number | string
  reposted_by_followed: number | string
}

type ExplicitInteractionCountRow = {
  author_id: string
  interaction_type: 'like' | 'comment' | 'repost' | 'bookmark'
  count: number | string
}

const RECENT_POOL_LOOKBACK_DAYS = 21
const SOCIAL_NEAR_BUCKET_DAYS = 7
const EXPLORATION_BUCKET_DAYS = 3
const RECENT_POOL_MIN_LIMIT = 120
const EXPLICIT_LIKES_LIMIT = 40
const EXPLICIT_COMMENTS_LIMIT = 20
const EXPLICIT_REPOSTS_LIMIT = 25
const EXPLICIT_BOOKMARKS_LIMIT = 35
const OPTIONAL_QUERY_TIMEOUT_MS = 1500
const INTEREST_PROFILE_TIMEOUT_MS = 2000
const DEBUG_FOR_YOU_TIMINGS = process.env.DEBUG_FOR_YOU_TIMINGS === '1'

function createEmptyViewerAuthorSignals() {
  return {
    likes: 0,
    comments: 0,
    reposts: 0,
    bookmarks: 0,
  }
}

function createEmptySecondDegreeSignals(): ViewerSecondDegreeSignals {
  return {
    likedByFollowed: 0,
    repostedByFollowed: 0,
  }
}

function subtractDays(timestamp: string, days: number) {
  const date = new Date(timestamp)
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString()
}

function roundScore(value: number) {
  return Math.round(value * 1000) / 1000
}

function logForYouTiming(label: string, startedAt: number) {
  if (!DEBUG_FOR_YOU_TIMINGS) {
    return
  }

  console.log(`[for-you-timing] ${label}: ${Date.now() - startedAt}ms`)
}

async function runOptionalFeedQuery<T>(
  label: string,
  fallbackValue: T,
  run: () => Promise<T>,
  timeoutMs = OPTIONAL_QUERY_TIMEOUT_MS,
) {
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  let finished = false

  const queryPromise = run()
    .then((value) => {
      finished = true
      return value
    })
    .catch((error) => {
      finished = true
      console.error(`For You ${label} load error:`, error)
      return fallbackValue
    })

  const timeoutPromise = new Promise<T>((resolve) => {
    timeoutId = setTimeout(() => {
      if (!finished) {
        console.warn(`For You ${label} timed out after ${timeoutMs}ms`)
      }
      resolve(fallbackValue)
    }, timeoutMs)
  })

  try {
    return await Promise.race([queryPromise, timeoutPromise])
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId)
    }
  }
}

function dampenCount(count: number) {
  return Math.sqrt(Math.max(0, count))
}

function getEngagementQualityScore(row: FallbackRow) {
  return roundScore(
    dampenCount(toInt(row.likes_count)) * 1.2 +
      dampenCount(toInt(row.comments_count)) * 4 +
      dampenCount(toInt(row.reposts_count)) * 3 +
      dampenCount(toInt(row.bookmarks_count)) * 4.5,
  )
}

function getFreshnessSortScore(createdAt: string, snapshotAt: string) {
  const ageMs = Math.max(0, new Date(snapshotAt).getTime() - new Date(createdAt).getTime())
  const ageHours = ageMs / (1000 * 60 * 60)
  return roundScore(Math.max(0, 12 - ageHours / 8))
}

function isWithinDays(createdAt: string, snapshotAt: string, days: number) {
  return createdAt >= subtractDays(snapshotAt, days)
}

function getCandidateTagScore(postId: string, tagsByPostId: Map<string, string[]>, tagAffinityScores: Map<string, number>) {
  const tags = tagsByPostId.get(postId) ?? []
  let total = 0

  for (const tag of tags) {
    total += tagAffinityScores.get(tag) ?? 0
  }

  return roundScore(total)
}

function hasTopTagMatch(postId: string, tagsByPostId: Map<string, string[]>, topTags: Set<string>) {
  if (topTags.size === 0) {
    return false
  }

  const tags = tagsByPostId.get(postId) ?? []
  return tags.some((tag) => topTags.has(tag))
}

function getSecondDegreeProofScore(signals: ViewerSecondDegreeSignals) {
  return roundScore(
    dampenCount(signals.likedByFollowed) * 1.1 +
      dampenCount(signals.repostedByFollowed) * 2.1,
  )
}

async function loadRecentPool(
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
  const recentStart = subtractDays(snapshotAt, RECENT_POOL_LOOKBACK_DAYS)
  return db<FallbackRow[]>`
    WITH recent_posts AS (
      SELECT p.id,
             p.user_id,
             p.created_at,
             p.is_repost,
             p.original_post_id
      FROM posts p
      WHERE p.created_at >= ${recentStart}
        AND p.created_at <= ${snapshotAt}
        ${userId ? db`AND p.user_id <> ${userId}` : db``}
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ${limit}
    ),
    like_counts AS (
      SELECT l.post_id, COUNT(*) as likes_count
      FROM likes l
      WHERE l.post_id IN (SELECT id FROM recent_posts)
      GROUP BY l.post_id
    ),
    comment_counts AS (
      SELECT c.post_id, COUNT(*) as comments_count
      FROM comments c
      WHERE c.post_id IN (SELECT id FROM recent_posts)
      GROUP BY c.post_id
    ),
    repost_counts AS (
      SELECT r.post_id, COUNT(*) as reposts_count
      FROM reposts r
      WHERE r.post_id IN (SELECT id FROM recent_posts)
      GROUP BY r.post_id
    ),
    bookmark_counts AS (
      SELECT b.post_id, COUNT(*) as bookmarks_count
      FROM bookmarks b
      WHERE b.post_id IN (SELECT id FROM recent_posts)
      GROUP BY b.post_id
    )
    SELECT rp.id,
           rp.user_id,
           rp.created_at,
           rp.is_repost,
           rp.original_post_id,
           COALESCE(lc.likes_count, 0) as likes_count,
           COALESCE(cc.comments_count, 0) as comments_count,
           COALESCE(rc.reposts_count, 0) as reposts_count,
           COALESCE(bc.bookmarks_count, 0) as bookmarks_count
    FROM recent_posts rp
    LEFT JOIN like_counts lc ON lc.post_id = rp.id
    LEFT JOIN comment_counts cc ON cc.post_id = rp.id
    LEFT JOIN repost_counts rc ON rc.post_id = rp.id
    LEFT JOIN bookmark_counts bc ON bc.post_id = rp.id
    ORDER BY rp.created_at DESC, rp.id DESC
  `
}

async function loadCandidateTags(
  db: Db,
  postIds: string[],
) {
  const tagsByPostId = new Map<string, string[]>()
  if (postIds.length === 0) {
    return tagsByPostId
  }

  const rows = await db<PostTagRow[]>`
    SELECT post_id, tag
    FROM post_tags
    WHERE post_id IN ${db(postIds)}
    ORDER BY tag ASC
  `

  for (const row of rows) {
    const existing = tagsByPostId.get(row.post_id) ?? []
    existing.push(row.tag)
    tagsByPostId.set(row.post_id, existing)
  }

  return tagsByPostId
}

async function loadExplicitAuthorSignalsByRecentPool(
  db: Db,
  {
    userId,
    authorIds,
  }: {
    userId: string | null
    authorIds: string[]
  },
) {
  const signalsByAuthor = new Map<string, ReturnType<typeof createEmptyViewerAuthorSignals>>()

  if (!userId || authorIds.length === 0) {
    return signalsByAuthor
  }

  const accumulate = (
    authorId: string,
    interactionType: ExplicitInteractionCountRow['interaction_type'],
    count: number,
  ) => {
    const existing = signalsByAuthor.get(authorId) ?? createEmptyViewerAuthorSignals()
    if (interactionType === 'like') {
      existing.likes += count
    } else if (interactionType === 'comment') {
      existing.comments += count
    } else if (interactionType === 'repost') {
      existing.reposts += count
    } else {
      existing.bookmarks += count
    }
    signalsByAuthor.set(authorId, existing)
  }

  const interactionRows = await db<ExplicitInteractionCountRow[]>`
    WITH recent_likes AS (
      SELECT post_id
      FROM likes
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT ${EXPLICIT_LIKES_LIMIT}
    ),
    recent_comments AS (
      SELECT post_id
      FROM comments
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT ${EXPLICIT_COMMENTS_LIMIT}
    ),
    recent_reposts AS (
      SELECT post_id
      FROM reposts
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT ${EXPLICIT_REPOSTS_LIMIT}
    ),
    recent_bookmarks AS (
      SELECT post_id
      FROM bookmarks
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT ${EXPLICIT_BOOKMARKS_LIMIT}
    ),
    recent_explicit_interactions AS (
      SELECT post_id, 'like'::text as interaction_type FROM recent_likes
      UNION ALL
      SELECT post_id, 'comment'::text as interaction_type FROM recent_comments
      UNION ALL
      SELECT post_id, 'repost'::text as interaction_type FROM recent_reposts
      UNION ALL
      SELECT post_id, 'bookmark'::text as interaction_type FROM recent_bookmarks
    )
    SELECT p.user_id as author_id,
           rei.interaction_type,
           COUNT(*) as count
    FROM recent_explicit_interactions rei
    JOIN posts p ON p.id = rei.post_id
    WHERE p.user_id IN ${db(authorIds)}
    GROUP BY p.user_id, rei.interaction_type
  `

  for (const row of interactionRows) {
    accumulate(row.author_id, row.interaction_type, toInt(row.count))
  }

  return signalsByAuthor
}

async function loadSecondDegreeSocialProof(
  db: Db,
  {
    followedUserIds,
    postIds,
  }: {
    followedUserIds: string[]
    postIds: string[]
  },
) {
  const proofByPostId = new Map<string, ViewerSecondDegreeSignals>()

  if (followedUserIds.length === 0 || postIds.length === 0) {
    return proofByPostId
  }

  const rows = await db<SecondDegreeSocialProofRow[]>`
    SELECT post_id,
           SUM(liked_by_followed) as liked_by_followed,
           SUM(reposted_by_followed) as reposted_by_followed
    FROM (
      SELECT l.post_id, COUNT(*) as liked_by_followed, 0 as reposted_by_followed
      FROM likes l
      WHERE l.user_id IN ${db(followedUserIds)}
        AND l.post_id IN ${db(postIds)}
      GROUP BY l.post_id

      UNION ALL

      SELECT r.post_id, 0 as liked_by_followed, COUNT(*) as reposted_by_followed
      FROM reposts r
      WHERE r.user_id IN ${db(followedUserIds)}
        AND r.post_id IN ${db(postIds)}
      GROUP BY r.post_id
    ) social_events
    GROUP BY post_id
  `

  for (const row of rows) {
    proofByPostId.set(row.post_id, {
      likedByFollowed: toInt(row.liked_by_followed),
      repostedByFollowed: toInt(row.reposted_by_followed),
    })
  }

  return proofByPostId
}

function createFallbackCandidate(
  row: FallbackRow,
  {
    followedAuthorIds,
    explicitSignalsByAuthor,
    implicitSignalsByAuthor,
    authorInterestScores,
    tagAffinityScores,
    tagsByPostId,
    secondDegreeSignalsByPostId,
  }: {
    followedAuthorIds: Set<string>
    explicitSignalsByAuthor: Map<string, ReturnType<typeof createEmptyViewerAuthorSignals>>
    implicitSignalsByAuthor: Map<string, ViewerImplicitAuthorSignals>
    authorInterestScores: Map<string, number>
    tagAffinityScores: Map<string, number>
    tagsByPostId: Map<string, string[]>
    secondDegreeSignalsByPostId: Map<string, ViewerSecondDegreeSignals>
  },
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
    bucketSources: [],
    isFollowedAuthor: followedAuthorIds.has(row.user_id),
    viewerAuthorSignals:
      explicitSignalsByAuthor.get(row.user_id) ?? createEmptyViewerAuthorSignals(),
    viewerImplicitAuthorSignals:
      implicitSignalsByAuthor.get(row.user_id) ?? createEmptyViewerImplicitAuthorSignals(),
    viewerInterestAuthorScore: authorInterestScores.get(row.user_id) ?? 0,
    viewerInterestTagScore: getCandidateTagScore(row.id, tagsByPostId, tagAffinityScores),
    viewerSecondDegreeSignals:
      secondDegreeSignalsByPostId.get(row.id) ?? createEmptySecondDegreeSignals(),
  }
}

function mergeBucketRows(
  bucket: CandidateBucket,
  rows: FallbackRow[],
  buildCandidate: (row: FallbackRow) => FeedCandidate,
  merged: Map<string, FeedCandidate>,
) {
  for (const row of rows) {
    const existing = merged.get(row.id)
    if (existing) {
      if (!existing.bucketSources.includes(bucket)) {
        existing.bucketSources.push(bucket)
      }
      continue
    }

    const candidate = buildCandidate(row)
    candidate.bucketSources.push(bucket)
    merged.set(row.id, candidate)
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
  const totalStartedAt = Date.now()
  const snapshotAt = cursor?.snapshotAt ?? new Date().toISOString()
  const poolLimit = Math.max(pageSize * 8, RECENT_POOL_MIN_LIMIT)
  const recentPoolStartedAt = Date.now()
  const [followedRows, rows] = await Promise.all([
    userId
      ? db<{ following_id: string }[]>`
          SELECT following_id
          FROM follows
          WHERE follower_id = ${userId}
        `
      : Promise.resolve([] as { following_id: string }[]),
    loadRecentPool(db, {
      snapshotAt,
      userId,
      limit: poolLimit,
    }),
  ])
  logForYouTiming('recent-pool-and-followed', recentPoolStartedAt)

  const followedAuthorIds = new Set(followedRows.map((row) => row.following_id))
  const candidateAuthorIds = [...new Set(rows.map((row) => row.user_id))]
  const candidatePostIds = rows.map((row) => row.id)
  let viewerInterestProfile = createEmptyViewerInterestProfile()
  if (userId) {
    const interestProfileStartedAt = Date.now()
    const [authorInterestProfile, tagInterestProfile] = await Promise.all([
      runOptionalFeedQuery(
        'author interest profile',
        createEmptyViewerAuthorInterestProfile(),
        () => withDbRetry(
          (freshDb) => loadViewerAuthorInterestProfile(freshDb, {
            userId,
            authorIds: candidateAuthorIds,
            snapshotAt,
          }),
          { attempts: 1 },
        ),
        INTEREST_PROFILE_TIMEOUT_MS,
      ),
      runOptionalFeedQuery(
        'tag interest profile',
        createEmptyViewerTagInterestProfile(),
        () => withDbRetry(
          (freshDb) => loadViewerTagInterestProfile(freshDb, {
            userId,
            snapshotAt,
          }),
          { attempts: 1 },
        ),
        INTEREST_PROFILE_TIMEOUT_MS,
      ),
    ])
    viewerInterestProfile = {
      ...authorInterestProfile,
      ...tagInterestProfile,
    }
    logForYouTiming('interest-profile', interestProfileStartedAt)
  }

  const topInterestTagSet = new Set(viewerInterestProfile.topTags)
  const explicitSignalsStartedAt = Date.now()
  const candidateTagsStartedAt = Date.now()
  const secondDegreeStartedAt = Date.now()
  const [
    explicitSignalsByAuthor,
    tagsByPostId,
    secondDegreeSignalsByPostId,
  ] = await Promise.all([
    userId && candidateAuthorIds.length > 0
      ? runOptionalFeedQuery(
          'explicit author signals',
          new Map<string, ReturnType<typeof createEmptyViewerAuthorSignals>>(),
          () => withDbRetry(
            (freshDb) => loadExplicitAuthorSignalsByRecentPool(freshDb, {
              userId,
              authorIds: candidateAuthorIds,
            }),
            { attempts: 1 },
          ),
        )
      : Promise.resolve(new Map<string, ReturnType<typeof createEmptyViewerAuthorSignals>>()),
    topInterestTagSet.size > 0
      ? runOptionalFeedQuery(
          'candidate tags',
          new Map<string, string[]>(),
          () => withDbRetry(
            (freshDb) => loadCandidateTags(freshDb, candidatePostIds),
            { attempts: 1 },
          ),
        )
      : Promise.resolve(new Map<string, string[]>()),
    userId && followedAuthorIds.size > 0
      ? runOptionalFeedQuery(
          'second-degree social',
          new Map<string, ViewerSecondDegreeSignals>(),
          () => withDbRetry(
            (freshDb) => loadSecondDegreeSocialProof(freshDb, {
              followedUserIds: [...followedAuthorIds],
              postIds: candidatePostIds,
            }),
            { attempts: 1 },
          ),
        )
      : Promise.resolve(new Map<string, ViewerSecondDegreeSignals>()),
  ])
  logForYouTiming('explicit-author-signals', explicitSignalsStartedAt)
  logForYouTiming('candidate-tags', candidateTagsStartedAt)
  logForYouTiming('second-degree-social', secondDegreeStartedAt)

  const socialNearLimit = Math.max(pageSize * 2, 24)
  const interestLimit = Math.max(pageSize * 2, 18)
  const secondDegreeLimit = Math.max(pageSize * 2, 16)
  const highQualityLimit = Math.max(pageSize * 2, 24)
  const explorationLimit = Math.max(Math.ceil(pageSize * 0.75), 8)

  const candidateAuthorInterestScores = new Map<string, number>()
  for (const authorId of candidateAuthorIds) {
    const implicitScore = viewerInterestProfile.authorInterestScores.get(authorId) ?? 0
    const explicitScore = computeAffinityBoost(
      explicitSignalsByAuthor.get(authorId) ?? createEmptyViewerAuthorSignals(),
    )
    const combinedScore = roundScore(implicitScore + explicitScore * 0.85)

    if (combinedScore > 0) {
      candidateAuthorInterestScores.set(authorId, combinedScore)
    }
  }

  const socialNear = rows
    .filter((row) =>
      followedAuthorIds.has(row.user_id) &&
      isWithinDays(row.created_at, snapshotAt, SOCIAL_NEAR_BUCKET_DAYS),
    )
    .sort((left, right) => {
      if (left.created_at !== right.created_at) {
        return left.created_at < right.created_at ? 1 : -1
      }

      return getEngagementQualityScore(right) - getEngagementQualityScore(left)
    })
    .slice(0, socialNearLimit)

  const interest = rows
    .filter((row) => {
      if (followedAuthorIds.has(row.user_id)) {
        return false
      }

      return (candidateAuthorInterestScores.get(row.user_id) ?? 0) > 0 ||
        hasTopTagMatch(row.id, tagsByPostId, topInterestTagSet)
    })
    .sort((left, right) => {
      const leftScore =
        (candidateAuthorInterestScores.get(left.user_id) ?? 0) +
        getCandidateTagScore(left.id, tagsByPostId, viewerInterestProfile.tagAffinityScores) +
        getFreshnessSortScore(left.created_at, snapshotAt)
      const rightScore =
        (candidateAuthorInterestScores.get(right.user_id) ?? 0) +
        getCandidateTagScore(right.id, tagsByPostId, viewerInterestProfile.tagAffinityScores) +
        getFreshnessSortScore(right.created_at, snapshotAt)

      if (leftScore !== rightScore) {
        return rightScore - leftScore
      }

      return left.created_at < right.created_at ? 1 : -1
    })
    .slice(0, interestLimit)

  const secondDegree = rows
    .filter((row) =>
      !followedAuthorIds.has(row.user_id) &&
      getSecondDegreeProofScore(secondDegreeSignalsByPostId.get(row.id) ?? createEmptySecondDegreeSignals()) > 0,
    )
    .sort((left, right) => {
      const leftScore = getSecondDegreeProofScore(
        secondDegreeSignalsByPostId.get(left.id) ?? createEmptySecondDegreeSignals(),
      ) + getFreshnessSortScore(left.created_at, snapshotAt)
      const rightScore = getSecondDegreeProofScore(
        secondDegreeSignalsByPostId.get(right.id) ?? createEmptySecondDegreeSignals(),
      ) + getFreshnessSortScore(right.created_at, snapshotAt)

      if (leftScore !== rightScore) {
        return rightScore - leftScore
      }

      return left.created_at < right.created_at ? 1 : -1
    })
    .slice(0, secondDegreeLimit)

  const highQuality = rows
    .filter((row) =>
      !followedAuthorIds.has(row.user_id) &&
      getEngagementQualityScore(row) > 0,
    )
    .sort((left, right) => {
      const leftScore = getEngagementQualityScore(left) + getFreshnessSortScore(left.created_at, snapshotAt)
      const rightScore = getEngagementQualityScore(right) + getFreshnessSortScore(right.created_at, snapshotAt)

      if (leftScore !== rightScore) {
        return rightScore - leftScore
      }

      return left.created_at < right.created_at ? 1 : -1
    })
    .slice(0, highQualityLimit)

  const exploration = rows
    .filter((row) => {
      if (followedAuthorIds.has(row.user_id)) {
        return false
      }

      if (!isWithinDays(row.created_at, snapshotAt, EXPLORATION_BUCKET_DAYS)) {
        return false
      }

      const authorInterestScore = candidateAuthorInterestScores.get(row.user_id) ?? 0
      const socialProofScore = getSecondDegreeProofScore(
        secondDegreeSignalsByPostId.get(row.id) ?? createEmptySecondDegreeSignals(),
      )
      const qualityScore = getEngagementQualityScore(row)

      return authorInterestScore < 2 &&
        socialProofScore === 0 &&
        (hasTopTagMatch(row.id, tagsByPostId, topInterestTagSet) || qualityScore >= 1.5)
    })
    .sort((left, right) => {
      const leftHasTopTag = hasTopTagMatch(left.id, tagsByPostId, topInterestTagSet) ? 1.5 : 0
      const rightHasTopTag = hasTopTagMatch(right.id, tagsByPostId, topInterestTagSet) ? 1.5 : 0
      const leftScore =
        leftHasTopTag +
        getFreshnessSortScore(left.created_at, snapshotAt) +
        getEngagementQualityScore(left) * 0.25
      const rightScore =
        rightHasTopTag +
        getFreshnessSortScore(right.created_at, snapshotAt) +
        getEngagementQualityScore(right) * 0.25

      if (leftScore !== rightScore) {
        return rightScore - leftScore
      }

      return left.created_at < right.created_at ? 1 : -1
    })
    .slice(0, explorationLimit)

  const buildCandidate = (row: FallbackRow) => createFallbackCandidate(row, {
    followedAuthorIds,
    explicitSignalsByAuthor,
    implicitSignalsByAuthor: viewerInterestProfile.implicitAuthorSignals,
    authorInterestScores: candidateAuthorInterestScores,
    tagAffinityScores: viewerInterestProfile.tagAffinityScores,
    tagsByPostId,
    secondDegreeSignalsByPostId,
  })

  const merged = new Map<string, FeedCandidate>()
  mergeBucketRows('social_near', socialNear, buildCandidate, merged)
  mergeBucketRows('interest', interest, buildCandidate, merged)
  mergeBucketRows('second_degree', secondDegree, buildCandidate, merged)
  mergeBucketRows('high_quality', highQuality, buildCandidate, merged)
  mergeBucketRows('exploration', exploration, buildCandidate, merged)

  if (merged.size === 0) {
    mergeBucketRows('high_quality', rows.slice(0, pageSize * 3), buildCandidate, merged)
  }

  const ranked = [...merged.values()]
    .map((candidate) => rankFeedCandidate(candidate, snapshotAt))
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

  logForYouTiming('fallback-total', totalStartedAt)

  return {
    metrics,
    nextCursor,
  }
}
