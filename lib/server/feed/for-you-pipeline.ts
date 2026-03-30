import { withDbRetry, withIsolatedDbRetry } from '@/lib/server/db'
import { encodeForYouCursor } from '@/lib/feed/cursor'
import { loadForYouCandidates } from '@/lib/feed/candidates'
import { diversifyRankedCandidates } from '@/lib/feed/diversify'
import { loadForYouFeedPage as loadRealtimeFallbackForYouPage } from '@/lib/feed/for-you'
import { hydrateFeedPosts } from '@/lib/feed/hydrate'
import { compareRankedFeedCandidates, rankFeedCandidate } from '@/lib/feed/ranking'
import type { ForYouCursor, ForYouFeedPage, RankedFeedCandidate } from '@/lib/feed/types'
import { attachPollsToPosts, loadPollsByPostId } from '@/lib/post-polls'
import { attachMediaToPosts, loadPostMediaByPostIds } from '@/lib/post-media-store'
import { attachTagsToPosts, loadTagsByPostIds } from '@/lib/post-tags'
import {
  type PreparedForYouCandidate,
  type PreparedForYouCandidateSet,
  type PreparedForYouSource,
  loadPreparedForYouCandidateSet,
  releaseForYouRecomputeLock,
  storePreparedForYouCandidateSet,
  tryAcquireForYouRecomputeLock,
} from '@/lib/server/feed/candidate-store'
import { isCacheDegraded } from '@/lib/server/cache/service'
import { getFeedPrecomputeConfig, isFeedPrecomputeEnabled } from '@/lib/server/feed/config'
import { getBackgroundJobConfig } from '@/lib/server/jobs/config'
import { getBackgroundJobBacklog } from '@/lib/server/jobs/queue'
import { incrementCounter } from '@/lib/server/observability/store'

function uniqueUserIds(userIds: Array<string | null | undefined>) {
  return [...new Set(userIds.filter((userId): userId is string | null => userId !== undefined))]
}

function getPrimarySource(candidate: RankedFeedCandidate): PreparedForYouSource {
  if (candidate.bucketSources.includes('followed')) {
    return 'followed'
  }

  if (candidate.bucketSources.includes('high_quality')) {
    return 'popular'
  }

  if (candidate.bucketSources.includes('personalized')) {
    return 'similar'
  }

  return 'fresh'
}

function toPreparedCandidate(candidate: RankedFeedCandidate): PreparedForYouCandidate {
  return {
    id: candidate.id,
    userId: candidate.userId,
    createdAt: candidate.createdAt,
    score: candidate.score,
    primarySource: getPrimarySource(candidate),
    bucketSources: candidate.bucketSources,
  }
}

function pickMixedCandidates(
  ranked: RankedFeedCandidate[],
  targetCount: number,
) {
  const { sourceMix } = getFeedPrecomputeConfig()
  const prepared = ranked.map(toPreparedCandidate)
  const groups = {
    followed: prepared.filter((candidate) => candidate.primarySource === 'followed'),
    popular: prepared.filter((candidate) => candidate.primarySource === 'popular'),
    similar: prepared.filter((candidate) => candidate.primarySource === 'similar'),
    fresh: prepared.filter((candidate) => candidate.primarySource === 'fresh'),
  }
  const quotas = {
    followed: Math.floor(targetCount * sourceMix.followed),
    popular: Math.floor(targetCount * sourceMix.popular),
    similar: Math.floor(targetCount * sourceMix.similar),
    fresh: Math.floor(targetCount * sourceMix.fresh),
  }

  const selectedIds = new Set<string>()
  const selected: PreparedForYouCandidate[] = []

  for (const [source, items] of Object.entries(groups) as Array<[PreparedForYouSource, PreparedForYouCandidate[]]>) {
    const quota = quotas[source]
    for (const candidate of items) {
      if (selected.length >= targetCount || quota <= 0) {
        break
      }

      if (selectedIds.has(candidate.id)) {
        continue
      }

      if (selected.filter((entry) => entry.primarySource === source).length >= quota) {
        continue
      }

      selected.push(candidate)
      selectedIds.add(candidate.id)
    }
  }

  for (const candidate of prepared) {
    if (selected.length >= targetCount) {
      break
    }

    if (selectedIds.has(candidate.id)) {
      continue
    }

    selected.push(candidate)
    selectedIds.add(candidate.id)
  }

  return selected
}

function filterAfterCursor(
  candidates: PreparedForYouCandidate[],
  cursor: ForYouCursor | null,
) {
  if (!cursor) {
    return candidates
  }

  return candidates.filter((candidate) => compareRankedFeedCandidates(candidate, cursor) > 0)
}

async function buildPreparedForYouCandidateSet(userId: string | null) {
  const snapshotAt = new Date().toISOString()
  const config = getFeedPrecomputeConfig()
  const candidateSizingPage = Math.max(Math.ceil(config.targetCandidates / 4), 15)

  const rawCandidates = await withDbRetry((db) => loadForYouCandidates(db, {
    userId,
    snapshotAt,
    pageSize: candidateSizingPage,
  }))

  const ranked = diversifyRankedCandidates(
    rawCandidates
      .map((candidate) => rankFeedCandidate(candidate, snapshotAt))
      .sort(compareRankedFeedCandidates),
  )

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    snapshotAt,
    userId,
    candidates: pickMixedCandidates(ranked, config.targetCandidates),
  } satisfies PreparedForYouCandidateSet
}

async function hydratePreparedPage(input: {
  userId: string | null
  prepared: PreparedForYouCandidateSet
  cursor: ForYouCursor | null
  pageSize: number
}) {
  const pageCandidates = filterAfterCursor(input.prepared.candidates, input.cursor).slice(0, input.pageSize + 1)
  const visibleCandidates = pageCandidates.slice(0, input.pageSize)

  const posts = await withDbRetry((db) => hydrateFeedPosts(db, {
    items: visibleCandidates.map((candidate) => ({ id: candidate.id })),
    userId: input.userId,
  }))

  const postIds = posts.map((post) => post.id)
  const pollsByPostId = await withIsolatedDbRetry((db) => loadPollsByPostId(db, postIds, input.userId))
  const mediaByPostId = await withIsolatedDbRetry((db) => loadPostMediaByPostIds(db, postIds))
  const tagsByPostId = await withIsolatedDbRetry((db) => loadTagsByPostIds(db, postIds))
  const lastVisible = visibleCandidates.at(-1)
  const nextCursor =
    pageCandidates.length > input.pageSize && lastVisible
      ? encodeForYouCursor({
          snapshotAt: input.prepared.snapshotAt,
          score: lastVisible.score,
          createdAt: lastVisible.createdAt,
          id: lastVisible.id,
        })
      : null

  return {
    nextCursor,
    posts: attachTagsToPosts(attachPollsToPosts(attachMediaToPosts(posts, mediaByPostId), pollsByPostId), tagsByPostId),
  } satisfies ForYouFeedPage
}

async function loadPreparedPage(input: {
  userId: string | null
  cursor: ForYouCursor | null
  pageSize: number
}) {
  const prepared = await loadPreparedForYouCandidateSet({
    userId: input.userId,
    snapshotAt: input.cursor?.snapshotAt ?? null,
  })

  if (!prepared || prepared.candidates.length === 0) {
    return null
  }

  return hydratePreparedPage({
    userId: input.userId,
    prepared,
    cursor: input.cursor,
    pageSize: input.pageSize,
  })
}

async function loadLiveCandidatePage(input: {
  userId: string | null
  cursor: ForYouCursor | null
  pageSize: number
}) {
  const snapshotAt = input.cursor?.snapshotAt ?? new Date().toISOString()
  const liveTargetCandidates = Math.max(input.pageSize * 4, 45)
  const candidateSizingPage = Math.max(Math.ceil(liveTargetCandidates / 4), 15)

  const rawCandidates = await withDbRetry((db) => loadForYouCandidates(db, {
    userId: input.userId,
    snapshotAt,
    pageSize: candidateSizingPage,
  }))

  const ranked = diversifyRankedCandidates(
    rawCandidates
      .map((candidate) => rankFeedCandidate(candidate, snapshotAt))
      .sort(compareRankedFeedCandidates),
  )

  const prepared = {
    version: 1,
    generatedAt: new Date().toISOString(),
    snapshotAt,
    userId: input.userId,
    candidates: pickMixedCandidates(ranked, liveTargetCandidates),
  } satisfies PreparedForYouCandidateSet

  if (prepared.candidates.length === 0) {
    return null
  }

  return hydratePreparedPage({
    userId: input.userId,
    prepared,
    cursor: input.cursor,
    pageSize: input.pageSize,
  })
}

export async function loadForYouFeedPage(input: {
  userId: string | null
  cursor: ForYouCursor | null
  pageSize: number
}) {
  const preparedPage = isCacheDegraded()
    ? null
    : await loadPreparedPage(input)
  if (preparedPage) {
    incrementCounter('feed.for_you.prepared.hit')
    return preparedPage
  }

  incrementCounter('feed.for_you.prepared.miss')
  try {
    const liveCandidatePage = await loadLiveCandidatePage(input)
    if (liveCandidatePage) {
      incrementCounter('feed.for_you.live_candidates.hit')
      return liveCandidatePage
    }
  } catch (error) {
    incrementCounter('feed.for_you.live_candidates.error')
    console.warn('For You live candidate fallback failed:', error)
  }

  incrementCounter('feed.for_you.fallback')
  const legacyFallbackInput =
    input.userId
      ? {
          ...input,
          userId: null,
        }
      : input
  const fallbackPage = await withDbRetry((db) => loadRealtimeFallbackForYouPage(db, legacyFallbackInput))
  const postIds = fallbackPage.posts.map((post) => post.id)
  const mediaByPostId = await withIsolatedDbRetry((db) => loadPostMediaByPostIds(db, postIds))
  const tagsByPostId = await withIsolatedDbRetry((db) => loadTagsByPostIds(db, postIds))

  return {
    nextCursor: fallbackPage.nextCursor,
    posts: attachTagsToPosts(attachMediaToPosts(fallbackPage.posts, mediaByPostId), tagsByPostId),
  }
}

export async function refreshForYouCandidateSet(userId: string | null) {
  if (!isFeedPrecomputeEnabled()) {
    return null as PreparedForYouCandidateSet | null
  }

  if (isCacheDegraded()) {
    incrementCounter('feed.for_you.recompute.skipped.cache_degraded')
    return null
  }

  const backlog = await getBackgroundJobBacklog()
  if (backlog.total >= getBackgroundJobConfig().recomputeBacklogThreshold) {
    incrementCounter('feed.for_you.recompute.skipped.jobs_backlog')
    return null
  }

  const lockAcquired = await tryAcquireForYouRecomputeLock(userId)
  if (!lockAcquired) {
    return null
  }

  try {
    const candidateSet = await buildPreparedForYouCandidateSet(userId)
    await storePreparedForYouCandidateSet(candidateSet)
    incrementCounter('feed.for_you.recompute.success')
    return candidateSet
  } catch (error) {
    incrementCounter('feed.for_you.recompute.error')
    console.error('For You candidate recompute error:', error)
    return null
  } finally {
    await releaseForYouRecomputeLock(userId)
  }
}

export async function refreshForYouCandidateSets(userIds: Array<string | null | undefined>) {
  const uniqueIds = uniqueUserIds(userIds)
  await Promise.all(uniqueIds.map((userId) => refreshForYouCandidateSet(userId)))
}

export async function refreshForYouCandidateSetForUserAndFollowers(userId: string) {
  const followerRows = await withDbRetry((db) => db<{ follower_id: string }[]>`
    SELECT follower_id
    FROM follows
    WHERE following_id = ${userId}
  `)

  await refreshForYouCandidateSets([userId, ...followerRows.map((row) => row.follower_id)])
}

export async function loadActiveFeedUserIds(limit?: number) {
  const config = getFeedPrecomputeConfig()
  const batchSize = limit ?? config.cronBatchSize
  const lookbackInterval = `${config.activeUserLookbackDays} days`

  const rows = await withDbRetry((db) => db<{ user_id: string }[]>`
    WITH activity AS (
      SELECT user_id, created_at
      FROM posts
      WHERE created_at >= NOW() - ${lookbackInterval}::interval

      UNION ALL

      SELECT user_id, created_at
      FROM likes
      WHERE created_at >= NOW() - ${lookbackInterval}::interval

      UNION ALL

      SELECT user_id, created_at
      FROM comments
      WHERE created_at >= NOW() - ${lookbackInterval}::interval

      UNION ALL

      SELECT user_id, created_at
      FROM reposts
      WHERE created_at >= NOW() - ${lookbackInterval}::interval

      UNION ALL

      SELECT user_id, created_at
      FROM bookmarks
      WHERE created_at >= NOW() - ${lookbackInterval}::interval

      UNION ALL

      SELECT follower_id as user_id, created_at
      FROM follows
      WHERE created_at >= NOW() - ${lookbackInterval}::interval
    )
    SELECT user_id
    FROM activity
    GROUP BY user_id
    ORDER BY MAX(created_at) DESC
    LIMIT ${batchSize}
  `)

  return rows.map((row) => row.user_id)
}
