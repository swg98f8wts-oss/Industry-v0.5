import { NextRequest, NextResponse } from 'next/server'
import type { FactCheckResponse } from '@/lib/ai/fact-check'
import { getSignedSession } from '@/lib/server/auth/session'
import {
  AiGenerationError,
  AiProviderNetworkError,
  AiUnavailableError,
} from '@/lib/server/ai/share-insight'
import {
  createFactCheckCacheHash,
  generateFactCheck,
  normalizeFactCheckInput,
} from '@/lib/server/ai/fact-check'
import { getAiConfig } from '@/lib/server/ai/config'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { cacheKeys } from '@/lib/server/cache/keys'
import { cacheGet, cacheSet } from '@/lib/server/cache/service'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { factCheckRequestSchema } from '@/lib/server/validation/ai'
import { observeRoute } from '@/lib/server/observability/request'

export async function POST(request: NextRequest) {
  return observeRoute('api.ai.fact_check', async () => {
    try {
      const session = await getSignedSession()
      if (!session?.userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }

      const rateLimit = await enforceRateLimit({
        request,
        userId: session.userId,
        policy: {
          scope: 'ai_fact_check',
          ...getRateLimitPolicies().factCheck,
        },
      })
      if (rateLimit && !rateLimit.allowed) {
        return createRateLimitResponse(rateLimit, 'Too many fact-check requests')
      }

      const payload = await request.json().catch(() => null)
      const parsed = factCheckRequestSchema.safeParse(payload)
      if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid fact-check request' }, { status: 400 })
      }

      const input = normalizeFactCheckInput(parsed.data)
      const config = getAiConfig()
      const cacheHash = createFactCheckCacheHash(input, config)
      const cacheKey = cacheKeys.aiFactCheck(cacheHash)
      const cached = await cacheGet<FactCheckResponse>(cacheKey)

      if (cached) {
        return NextResponse.json({
          ...cached,
          cached: true,
        })
      }

      const result = await generateFactCheck(input, config)
      await cacheSet(cacheKey, result, config.factCheckCacheTtlSeconds)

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
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Fact check failed' }, { status })
      }

      console.error('Fact check error:', error)
      return NextResponse.json({ error: 'Failed to fact check post' }, { status: 500 })
    }
  })
}
