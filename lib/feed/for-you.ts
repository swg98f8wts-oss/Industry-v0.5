import postgres from 'postgres'
import { loadForYouCandidates } from '@/lib/feed/candidates'
import { encodeForYouCursor } from '@/lib/feed/cursor'
import { diversifyRankedCandidates } from '@/lib/feed/diversify'
import { hydrateFeedPosts } from '@/lib/feed/hydrate'
import { compareRankedFeedCandidates, rankFeedCandidate } from '@/lib/feed/ranking'
import type { ForYouCursor, ForYouFeedPage, RankedFeedCandidate } from '@/lib/feed/types'

type Db = ReturnType<typeof postgres>

const DEFAULT_PAGE_SIZE = 15

function filterCandidatesAfterCursor(candidates: RankedFeedCandidate[], cursor: ForYouCursor | null) {
  if (!cursor) {
    return candidates
  }

  return candidates.filter((candidate) => compareRankedFeedCandidates(candidate, cursor) > 0)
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
  const candidates = await loadForYouCandidates(db, {
    userId,
    snapshotAt,
    pageSize,
  })

  const ranked = candidates
    .map((candidate) => rankFeedCandidate(candidate, snapshotAt))
    .sort(compareRankedFeedCandidates)

  const diversified = diversifyRankedCandidates(ranked)
  const pageCandidates = filterCandidatesAfterCursor(diversified, cursor).slice(0, pageSize + 1)
  const visibleCandidates = pageCandidates.slice(0, pageSize)
  const posts = await hydrateFeedPosts(db, {
    userId,
    metrics: visibleCandidates.map((candidate) => ({
      id: candidate.id,
      likesCount: candidate.likesCount,
      commentsCount: candidate.commentsCount,
      repostsCount: candidate.repostsCount,
      bookmarksCount: candidate.bookmarksCount,
    })),
  })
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
