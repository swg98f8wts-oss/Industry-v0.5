import type {
  FeedCandidate,
  RankedFeedCandidate,
  ViewerAuthorSignals,
  ViewerImplicitAuthorSignals,
  ViewerSecondDegreeSignals,
} from '@/lib/feed/types'
import { getForYouRankingTuning } from '@/lib/server/feed/config'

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
  implicitView2s: 0.35,
  implicitView5s: 1.15,
  implicitOpenPost: 1.4,
  implicitOpenComments: 2.6,
  implicitOpenProfile: 2.25,
  implicitAffinityCap: 6,
  interestAuthor: 0.35,
  interestTag: 1.6,
  interestMatchCap: 8,
  secondDegreeLike: 1.15,
  secondDegreeRepost: 2.2,
  secondDegreeCap: 5,
  explorationBonus: 0.75,
  hidePostPenalty: 3.25,
  hidePostPenaltyCap: 8,
  weakSignalImpressionFloor: 4,
  weakSignalPenalty: 0.4,
  weakSignalPenaltyCap: 1.25,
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

export function computeImplicitAffinityBoost(signals: ViewerImplicitAuthorSignals) {
  const rawScore =
    dampenCount(signals.view2s) * FOR_YOU_RANKING_WEIGHTS.implicitView2s +
    dampenCount(signals.view5s) * FOR_YOU_RANKING_WEIGHTS.implicitView5s +
    dampenCount(signals.openPost) * FOR_YOU_RANKING_WEIGHTS.implicitOpenPost +
    dampenCount(signals.openComments) * FOR_YOU_RANKING_WEIGHTS.implicitOpenComments +
    dampenCount(signals.openProfile) * FOR_YOU_RANKING_WEIGHTS.implicitOpenProfile

  return roundScore(Math.min(FOR_YOU_RANKING_WEIGHTS.implicitAffinityCap, rawScore))
}

export function computeInterestMatchScore(candidate: FeedCandidate) {
  const rawScore =
    candidate.viewerInterestAuthorScore * FOR_YOU_RANKING_WEIGHTS.interestAuthor +
    dampenCount(candidate.viewerInterestTagScore) * FOR_YOU_RANKING_WEIGHTS.interestTag

  return roundScore(Math.min(FOR_YOU_RANKING_WEIGHTS.interestMatchCap, rawScore))
}

export function computeSecondDegreeSocialScore(signals: ViewerSecondDegreeSignals) {
  const rawScore =
    dampenCount(signals.likedByFollowed) * FOR_YOU_RANKING_WEIGHTS.secondDegreeLike +
    dampenCount(signals.repostedByFollowed) * FOR_YOU_RANKING_WEIGHTS.secondDegreeRepost

  return roundScore(Math.min(FOR_YOU_RANKING_WEIGHTS.secondDegreeCap, rawScore))
}

export function computeWeakSignalPenalty(signals: ViewerImplicitAuthorSignals) {
  const positiveSignals =
    signals.view2s +
    signals.view5s +
    signals.openComments +
    signals.openProfile +
    signals.openPost

  if (
    signals.impressions < FOR_YOU_RANKING_WEIGHTS.weakSignalImpressionFloor ||
    positiveSignals > 0
  ) {
    return 0
  }

  const excessImpressions =
    signals.impressions - FOR_YOU_RANKING_WEIGHTS.weakSignalImpressionFloor + 1
  const rawPenalty =
    dampenCount(excessImpressions) * FOR_YOU_RANKING_WEIGHTS.weakSignalPenalty

  return roundScore(Math.min(FOR_YOU_RANKING_WEIGHTS.weakSignalPenaltyCap, rawPenalty))
}

export function computeHidePostPenalty(signals: ViewerImplicitAuthorSignals) {
  if (signals.hidePost <= 0) {
    return 0
  }

  const rawPenalty =
    dampenCount(signals.hidePost) * FOR_YOU_RANKING_WEIGHTS.hidePostPenalty

  return roundScore(Math.min(FOR_YOU_RANKING_WEIGHTS.hidePostPenaltyCap, rawPenalty))
}

export function computeFreshnessScore(createdAt: string, snapshotAt: string) {
  const ageMs = Math.max(0, new Date(snapshotAt).getTime() - new Date(createdAt).getTime())
  const ageHours = ageMs / (1000 * 60 * 60)
  const freshness = FOR_YOU_RANKING_WEIGHTS.freshnessMax - ageHours / FOR_YOU_RANKING_WEIGHTS.freshnessDecayHours

  return roundScore(Math.max(0, freshness))
}

export function rankFeedCandidate(candidate: FeedCandidate, snapshotAt: string): RankedFeedCandidate {
  const tuning = getForYouRankingTuning()
  const followedBoost = candidate.isFollowedAuthor ? FOR_YOU_RANKING_WEIGHTS.followBoost : 0
  const affinityBoost = computeAffinityBoost(candidate.viewerAuthorSignals)
  const implicitAffinityBoost = computeImplicitAffinityBoost(candidate.viewerImplicitAuthorSignals)
  const interestMatchScore = computeInterestMatchScore(candidate)
  const secondDegreeSocialScore = computeSecondDegreeSocialScore(candidate.viewerSecondDegreeSignals)
  const engagementScore = computeEngagementScore(candidate)
  const freshnessScore = computeFreshnessScore(candidate.createdAt, snapshotAt)
  const explorationBonus = candidate.bucketSources.includes('exploration')
    ? FOR_YOU_RANKING_WEIGHTS.explorationBonus
    : 0
  const hidePostPenalty = computeHidePostPenalty(candidate.viewerImplicitAuthorSignals)
  const weakSignalPenalty = computeWeakSignalPenalty(candidate.viewerImplicitAuthorSignals)
  // TODO(phase-5): add lightweight post-type affinity once we have enough stable behavioral data to justify it.
  const total = roundScore(
    followedBoost * tuning.followMultiplier +
      (affinityBoost + implicitAffinityBoost) * tuning.affinityMultiplier +
      interestMatchScore * tuning.interestMultiplier +
      secondDegreeSocialScore * tuning.secondDegreeMultiplier +
      engagementScore * tuning.engagementMultiplier +
      freshnessScore * tuning.freshnessMultiplier -
      (hidePostPenalty + weakSignalPenalty) * tuning.penaltyMultiplier +
      explorationBonus * tuning.explorationMultiplier
  )

  return {
    ...candidate,
    score: total,
    scoreBreakdown: {
      followedBoost,
      affinityBoost,
      implicitAffinityBoost,
      interestMatchScore,
      secondDegreeSocialScore,
      engagementScore,
      freshnessScore,
      explorationBonus,
      hidePostPenalty,
      weakSignalPenalty,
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
