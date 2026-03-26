import { readBooleanEnv, readFloatEnv, readIntegerEnv } from '@/lib/server/env'

function normalizeShare(value: number | undefined, fallback: number) {
  if (value === undefined) {
    return fallback
  }

  return value > 1 ? value / 100 : value
}

export function isFeedPrecomputeEnabled() {
  return readBooleanEnv('FEED_PRECOMPUTE_ENABLED', true)
}

export function getFeedPrecomputeConfig() {
  const followedShare = normalizeShare(readFloatEnv('FEED_FOR_YOU_SOURCE_FOLLOWED_SHARE'), 0.4)
  const popularShare = normalizeShare(readFloatEnv('FEED_FOR_YOU_SOURCE_POPULAR_SHARE'), 0.3)
  const similarShare = normalizeShare(readFloatEnv('FEED_FOR_YOU_SOURCE_SIMILAR_SHARE'), 0.2)
  const freshShare = normalizeShare(readFloatEnv('FEED_FOR_YOU_SOURCE_FRESH_SHARE'), 0.1)
  const shareTotal = followedShare + popularShare + similarShare + freshShare

  return {
    candidateSetSeconds: readIntegerEnv('FEED_PRECOMPUTE_CANDIDATE_TTL_SECONDS', 300) ?? 300,
    recomputeLockSeconds: readIntegerEnv('FEED_PRECOMPUTE_LOCK_TTL_SECONDS', 30) ?? 30,
    targetCandidates: readIntegerEnv('FEED_PRECOMPUTE_TARGET_CANDIDATES', 90) ?? 90,
    cronBatchSize: readIntegerEnv('FEED_PRECOMPUTE_CRON_BATCH_SIZE', 25) ?? 25,
    activeUserLookbackDays: readIntegerEnv('FEED_PRECOMPUTE_ACTIVE_LOOKBACK_DAYS', 14) ?? 14,
    sourceMix: shareTotal > 0
      ? {
          followed: followedShare / shareTotal,
          popular: popularShare / shareTotal,
          similar: similarShare / shareTotal,
          fresh: freshShare / shareTotal,
        }
      : {
          followed: 0.4,
          popular: 0.3,
          similar: 0.2,
          fresh: 0.1,
        },
  }
}

export function getForYouRankingTuning() {
  return {
    followMultiplier: readFloatEnv('FEED_RANK_FOLLOW_MULTIPLIER', 1) ?? 1,
    affinityMultiplier: readFloatEnv('FEED_RANK_AFFINITY_MULTIPLIER', 1) ?? 1,
    interestMultiplier: readFloatEnv('FEED_RANK_INTEREST_MULTIPLIER', 1) ?? 1,
    secondDegreeMultiplier: readFloatEnv('FEED_RANK_SECOND_DEGREE_MULTIPLIER', 1) ?? 1,
    engagementMultiplier: readFloatEnv('FEED_RANK_ENGAGEMENT_MULTIPLIER', 1) ?? 1,
    freshnessMultiplier: readFloatEnv('FEED_RANK_FRESHNESS_MULTIPLIER', 1) ?? 1,
    explorationMultiplier: readFloatEnv('FEED_RANK_EXPLORATION_MULTIPLIER', 1) ?? 1,
    penaltyMultiplier: readFloatEnv('FEED_RANK_PENALTY_MULTIPLIER', 1) ?? 1,
  }
}
