import type { FeedCandidate, RankedFeedCandidate, ViewerAuthorSignals } from '@/lib/feed/types'

export const FOR_YOU_RANKING_WEIGHTS = {
  followBoost: 6,
  engagementLike: 1.2,
  engagementComment: 4,
  engagementRepost: 3,
  engagementBookmark: 4.5,
  affinityLike: 1.5,
  affinityComment: 5,
  affinityRepost: 4,
  affinityBookmark: 5,
  affinityCap: 12,
  freshnessMax: 12,
  freshnessDecayHours: 6,
} as const

function dampenCount(count: number) {
  return Math.sqrt(Math.max(0, count))
}

function roundScore(value: number) {
  return Math.round(value * 1000) / 1000
}

export function computeEngagementScore(candidate: FeedCandidate) {
  return roundScore(
    dampenCount(candidate.likesCount) * FOR_YOU_RANKING_WEIGHTS.engagementLike +
      dampenCount(candidate.commentsCount) * FOR_YOU_RANKING_WEIGHTS.engagementComment +
      dampenCount(candidate.repostsCount) * FOR_YOU_RANKING_WEIGHTS.engagementRepost +
      dampenCount(candidate.bookmarksCount) * FOR_YOU_RANKING_WEIGHTS.engagementBookmark,
  )
}

export function computeAffinityBoost(signals: ViewerAuthorSignals) {
  const rawScore =
    dampenCount(signals.likes) * FOR_YOU_RANKING_WEIGHTS.affinityLike +
    dampenCount(signals.comments) * FOR_YOU_RANKING_WEIGHTS.affinityComment +
    dampenCount(signals.reposts) * FOR_YOU_RANKING_WEIGHTS.affinityRepost +
    dampenCount(signals.bookmarks) * FOR_YOU_RANKING_WEIGHTS.affinityBookmark

  return roundScore(Math.min(FOR_YOU_RANKING_WEIGHTS.affinityCap, rawScore))
}

export function computeFreshnessScore(createdAt: string, snapshotAt: string) {
  const ageMs = Math.max(0, new Date(snapshotAt).getTime() - new Date(createdAt).getTime())
  const ageHours = ageMs / (1000 * 60 * 60)
  const freshness = FOR_YOU_RANKING_WEIGHTS.freshnessMax - ageHours / FOR_YOU_RANKING_WEIGHTS.freshnessDecayHours

  return roundScore(Math.max(0, freshness))
}

export function rankFeedCandidate(candidate: FeedCandidate, snapshotAt: string): RankedFeedCandidate {
  const followedBoost = candidate.isFollowedAuthor ? FOR_YOU_RANKING_WEIGHTS.followBoost : 0
  const affinityBoost = computeAffinityBoost(candidate.viewerAuthorSignals)
  const engagementScore = computeEngagementScore(candidate)
  const freshnessScore = computeFreshnessScore(candidate.createdAt, snapshotAt)
  // TODO(phase-3): blend in implicit behavior signals from post_events:
  // - boost repeated view_2s / view_5s
  // - boost open_comments when it signals genuine interest
  // - downrank hide_post events
  const total = roundScore(followedBoost + affinityBoost + engagementScore + freshnessScore)

  return {
    ...candidate,
    score: total,
    scoreBreakdown: {
      followedBoost,
      affinityBoost,
      engagementScore,
      freshnessScore,
    },
  }
}

export function compareRankedFeedCandidates(
  left: Pick<RankedFeedCandidate, 'score' | 'createdAt' | 'id'>,
  right: Pick<RankedFeedCandidate, 'score' | 'createdAt' | 'id'>,
) {
  if (left.score !== right.score) {
    return right.score - left.score
  }

  const createdAtDifference = new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
  if (createdAtDifference !== 0) {
    return createdAtDifference
  }

  return right.id.localeCompare(left.id)
}
