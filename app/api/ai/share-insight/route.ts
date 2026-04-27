import { NextRequest, NextResponse } from 'next/server'
import type { ShareInsightResponse } from '@/lib/ai/share-insight'
import { getSignedSession } from '@/lib/server/auth/session'
import {
  AiGenerationError,
  AiProviderNetworkError,
  AiUnavailableError,
  createShareInsightCacheHash,
  generateShareInsightDrafts,
  normalizeShareInsightInput,
} from '@/lib/server/ai/share-insight'
import { getAiConfig } from '@/lib/server/ai/config'
import { fetchShareInsightPageContext } from '@/lib/server/ai/url-context'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { cacheKeys } from '@/lib/server/cache/keys'
import { cacheGet, cacheSet } from '@/lib/server/cache/service'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { shareInsightRequestSchema } from '@/lib/server/validation/ai'
import { observeRoute } from '@/lib/server/observability/request'

export async function POST(request: NextRequest) {
  return observeRoute('api.ai.share_insight', async () => {
    try {
      const session = await getSignedSession()
      if (!session?.userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }

      const rateLimit = await enforceRateLimit({
        request,
        userId: session.userId,
        policy: {
          scope: 'ai_share_insight',
          ...getRateLimitPolicies().shareInsight,
        },
      })
      if (rateLimit && !rateLimit.allowed) {
        return createRateLimitResponse(rateLimit, 'Too many AI draft requests')
      }

      const payload = await request.json().catch(() => null)
      const parsed = shareInsightRequestSchema.safeParse(payload)
      if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid AI draft request' }, { status: 400 })
      }

      const input = normalizeShareInsightInput(parsed.data)
      const config = getAiConfig()
      const pageContext = await fetchShareInsightPageContext(input.url, config)
      const cacheHash = createShareInsightCacheHash(input, config, pageContext)
      const cacheKey = cacheKeys.aiShareInsight(cacheHash)
      const cached = await cacheGet<ShareInsightResponse>(cacheKey)

      if (cached) {
        return NextResponse.json({
          ...cached,
          cached: true,
        })
      }

      const result = await generateShareInsightDrafts(input, config, pageContext)
      await cacheSet(cacheKey, result, config.shareInsightCacheTtlSeconds)

      return NextResponse.json({
        ...result,
        cached: false,
      })
    } catch (error) {
      if (
        error instanceof AiUnavailableError
        || error instanceof AiProviderNetworkError
        || error instanceof AiGenerationError
        || (error instanceof Error && 'status' in error)
      ) {
        const status = typeof (error as { status?: unknown }).status === 'number'
          ? (error as { status: number }).status
          : 500
        return NextResponse.json({ error: error instanceof Error ? error.message : 'AI request failed' }, { status })
      }

      console.error('Share insight error:', error)
      return NextResponse.json({ error: 'Failed to create AI drafts' }, { status: 500 })
    }
  })
}
