import { NextRequest, NextResponse } from 'next/server'
import { getCacheAdapter } from '@/lib/server/cache'
import { isRateLimitEnabled } from '@/lib/server/cache/config'
import { cacheKeys } from '@/lib/server/cache/keys'

type RateLimitPolicy = {
  scope: string
  limit: number
  windowSeconds: number
}

function getRequestIp(request: NextRequest) {
  const forwardedFor = request.headers.get('x-forwarded-for')
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim()
    if (first) {
      return first
    }
  }

  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) {
    return realIp
  }

  return 'unknown'
}

function normalizeIdentifier(value: string) {
  return value.replace(/[^a-zA-Z0-9:_-]/g, '_')
}

export async function enforceRateLimit(input: {
  request: NextRequest
  policy: RateLimitPolicy
  userId?: string | null
  identifierSuffix?: string | null
}) {
  if (!isRateLimitEnabled()) {
    return null
  }

  const identifier = input.userId
    ? `user:${input.userId}`
    : `ip:${getRequestIp(input.request)}`
  const suffix = input.identifierSuffix ? `:${normalizeIdentifier(input.identifierSuffix)}` : ''
  const key = cacheKeys.rateLimit(input.policy.scope, `${identifier}${suffix}`)
  const result = await getCacheAdapter().increment(key, {
    ttlSeconds: input.policy.windowSeconds,
  })

  if (!result) {
    return null
  }

  const remaining = Math.max(0, input.policy.limit - result.value)
  return {
    allowed: result.value <= input.policy.limit,
    limit: input.policy.limit,
    remaining,
    retryAfterSeconds: result.ttlSeconds ?? input.policy.windowSeconds,
  }
}

export function createRateLimitResponse(result: {
  limit: number
  remaining: number
  retryAfterSeconds: number
}, message = 'Too many requests') {
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: {
        'Retry-After': String(result.retryAfterSeconds),
        'X-RateLimit-Limit': String(result.limit),
        'X-RateLimit-Remaining': String(result.remaining),
      },
    },
  )
}
