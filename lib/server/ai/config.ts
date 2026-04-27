import { readBooleanEnv, readEnv, readIntegerEnv, resolveProvider } from '@/lib/server/env'

export type AiProvider = 'gemini'

const SUPPORTED_AI_PROVIDERS = ['gemini'] as const

function isAiExplicitlyEnabled() {
  return readEnv('AI_FEATURES_ENABLED') !== undefined
    ? readBooleanEnv('AI_FEATURES_ENABLED', false)
    : Boolean(readEnv('GEMINI_API_KEY'))
}

export function getAiConfig() {
  return {
    enabled: isAiExplicitlyEnabled(),
    provider: resolveProvider('AI_PROVIDER', SUPPORTED_AI_PROVIDERS, 'gemini'),
    geminiApiKey: readEnv('GEMINI_API_KEY'),
    shareInsightModel: readEnv('AI_MODEL_SHARE_INSIGHT') ?? readEnv('AI_MODEL_DRAFT') ?? 'gemini-2.5-flash-lite',
    factCheckModel: readEnv('AI_MODEL_FACT_CHECK') ?? readEnv('AI_MODEL_SHARE_INSIGHT') ?? 'gemini-2.5-flash-lite',
    shareInsightCacheTtlSeconds: readIntegerEnv('AI_SHARE_INSIGHT_CACHE_TTL_SECONDS', 86_400) ?? 86_400,
    factCheckCacheTtlSeconds: readIntegerEnv('AI_FACT_CHECK_CACHE_TTL_SECONDS', 86_400) ?? 86_400,
    requestTimeoutMs: readIntegerEnv('AI_REQUEST_TIMEOUT_MS', 15_000) ?? 15_000,
    shareInsightMaxOutputTokens: readIntegerEnv('AI_SHARE_INSIGHT_MAX_OUTPUT_TOKENS', 1_200) ?? 1_200,
    factCheckMaxOutputTokens: readIntegerEnv('AI_FACT_CHECK_MAX_OUTPUT_TOKENS', 1_500) ?? 1_500,
    shareInsightUrlFetchEnabled: readBooleanEnv('AI_SHARE_INSIGHT_URL_FETCH_ENABLED', true),
    shareInsightUrlFetchTimeoutMs: readIntegerEnv('AI_SHARE_INSIGHT_URL_FETCH_TIMEOUT_MS', 5_000) ?? 5_000,
    shareInsightUrlFetchMaxBytes: readIntegerEnv('AI_SHARE_INSIGHT_URL_FETCH_MAX_BYTES', 300_000) ?? 300_000,
    shareInsightUrlTextMaxChars: readIntegerEnv('AI_SHARE_INSIGHT_URL_TEXT_MAX_CHARS', 4_000) ?? 4_000,
  }
}

export type AiConfig = ReturnType<typeof getAiConfig>
