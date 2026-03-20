import type { RankedFeedCandidate } from '@/lib/feed/types'

const DEFAULT_FIRST_PAGE_AUTHOR_WINDOW = 12
const DEFAULT_MAX_AUTHOR_POSTS_IN_FIRST_WINDOW = 2

function dedupeCandidates(candidates: RankedFeedCandidate[]) {
  const seenCanonicalIds = new Set<string>()
  const deduped: RankedFeedCandidate[] = []

  for (const candidate of candidates) {
    const canonicalId = candidate.originalPostId ?? candidate.id
    if (seenCanonicalIds.has(canonicalId)) {
      continue
    }

    seenCanonicalIds.add(canonicalId)
    deduped.push(candidate)
  }

  return deduped
}

export function diversifyRankedCandidates(
  candidates: RankedFeedCandidate[],
  options?: {
    firstPageAuthorWindow?: number
    maxAuthorPostsInFirstWindow?: number
  },
) {
  const firstPageAuthorWindow = options?.firstPageAuthorWindow ?? DEFAULT_FIRST_PAGE_AUTHOR_WINDOW
  const maxAuthorPostsInFirstWindow =
    options?.maxAuthorPostsInFirstWindow ?? DEFAULT_MAX_AUTHOR_POSTS_IN_FIRST_WINDOW
  const remaining = dedupeCandidates(candidates)
  const authorCounts = new Map<string, number>()
  const diversified: RankedFeedCandidate[] = []

  while (remaining.length > 0) {
    const previousAuthorId = diversified.at(-1)?.userId ?? null
    const strictIndex = remaining.findIndex((candidate) => {
      const seenCount = authorCounts.get(candidate.userId) ?? 0
      const exceedsFirstWindowLimit =
        diversified.length < firstPageAuthorWindow && seenCount >= maxAuthorPostsInFirstWindow

      return candidate.userId !== previousAuthorId && !exceedsFirstWindowLimit
    })

    const nextIndex =
      strictIndex !== -1
        ? strictIndex
        : remaining.findIndex((candidate) => candidate.userId !== previousAuthorId)

    const [nextCandidate] = remaining.splice(nextIndex === -1 ? 0 : nextIndex, 1)
    diversified.push(nextCandidate)
    authorCounts.set(nextCandidate.userId, (authorCounts.get(nextCandidate.userId) ?? 0) + 1)
  }

  return diversified
}
