import { readBooleanEnv, readIntegerEnv } from '@/lib/server/env'

export function isCacheEnabled() {
  return readBooleanEnv('CACHE_ENABLED', true)
}

export function isRateLimitEnabled() {
  return readBooleanEnv('RATE_LIMIT_ENABLED', true)
}

export function getCacheTtls() {
  return {
    forYouFeedSeconds: readIntegerEnv('CACHE_TTL_FOR_YOU_SECONDS', 45) ?? 45,
    followingFeedSeconds: readIntegerEnv('CACHE_TTL_FOLLOWING_SECONDS', 20) ?? 20,
    profileSummarySeconds: readIntegerEnv('CACHE_TTL_PROFILE_SECONDS', 90) ?? 90,
    searchTagsSeconds: readIntegerEnv('CACHE_TTL_SEARCH_TAGS_SECONDS', 45) ?? 45,
    searchTrendingSeconds: readIntegerEnv('CACHE_TTL_SEARCH_TRENDING_SECONDS', 60) ?? 60,
  }
}

export function getRateLimitPolicies() {
  return {
    authLogin: {
      limit: readIntegerEnv('RATE_LIMIT_AUTH_LOGIN_MAX', 10) ?? 10,
      windowSeconds: readIntegerEnv('RATE_LIMIT_AUTH_LOGIN_WINDOW_SECONDS', 300) ?? 300,
    },
    authRegister: {
      limit: readIntegerEnv('RATE_LIMIT_AUTH_REGISTER_MAX', 5) ?? 5,
      windowSeconds: readIntegerEnv('RATE_LIMIT_AUTH_REGISTER_WINDOW_SECONDS', 3600) ?? 3600,
    },
    authVerifyEmail: {
      limit: readIntegerEnv('RATE_LIMIT_AUTH_VERIFY_EMAIL_MAX', 12) ?? 12,
      windowSeconds: readIntegerEnv('RATE_LIMIT_AUTH_VERIFY_EMAIL_WINDOW_SECONDS', 900) ?? 900,
    },
    authResendVerification: {
      limit: readIntegerEnv('RATE_LIMIT_AUTH_RESEND_VERIFICATION_MAX', 5) ?? 5,
      windowSeconds: readIntegerEnv('RATE_LIMIT_AUTH_RESEND_VERIFICATION_WINDOW_SECONDS', 3600) ?? 3600,
    },
    accountSecurity: {
      limit: readIntegerEnv('RATE_LIMIT_ACCOUNT_SECURITY_MAX', 10) ?? 10,
      windowSeconds: readIntegerEnv('RATE_LIMIT_ACCOUNT_SECURITY_WINDOW_SECONDS', 900) ?? 900,
    },
    createPost: {
      limit: readIntegerEnv('RATE_LIMIT_POST_CREATE_MAX', 12) ?? 12,
      windowSeconds: readIntegerEnv('RATE_LIMIT_POST_CREATE_WINDOW_SECONDS', 300) ?? 300,
    },
    createComment: {
      limit: readIntegerEnv('RATE_LIMIT_COMMENT_CREATE_MAX', 24) ?? 24,
      windowSeconds: readIntegerEnv('RATE_LIMIT_COMMENT_CREATE_WINDOW_SECONDS', 300) ?? 300,
    },
    toggleLike: {
      limit: readIntegerEnv('RATE_LIMIT_POST_LIKE_MAX', 180) ?? 180,
      windowSeconds: readIntegerEnv('RATE_LIMIT_POST_LIKE_WINDOW_SECONDS', 60) ?? 60,
    },
    toggleCommentLike: {
      limit: readIntegerEnv('RATE_LIMIT_COMMENT_LIKE_MAX', 180) ?? 180,
      windowSeconds: readIntegerEnv('RATE_LIMIT_COMMENT_LIKE_WINDOW_SECONDS', 60) ?? 60,
    },
    userSearch: {
      limit: readIntegerEnv('RATE_LIMIT_USER_SEARCH_MAX', 90) ?? 90,
      windowSeconds: readIntegerEnv('RATE_LIMIT_USER_SEARCH_WINDOW_SECONDS', 60) ?? 60,
    },
    shareInsight: {
      limit: readIntegerEnv('RATE_LIMIT_AI_SHARE_INSIGHT_MAX', 10) ?? 10,
      windowSeconds: readIntegerEnv('RATE_LIMIT_AI_SHARE_INSIGHT_WINDOW_SECONDS', 3600) ?? 3600,
    },
    factCheck: {
      limit: readIntegerEnv('RATE_LIMIT_AI_FACT_CHECK_MAX', 6) ?? 6,
      windowSeconds: readIntegerEnv('RATE_LIMIT_AI_FACT_CHECK_WINDOW_SECONDS', 3600) ?? 3600,
    },
  }
}
