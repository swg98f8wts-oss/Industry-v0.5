import { after, NextRequest, NextResponse } from 'next/server'
import { setSession } from '@/lib/auth'
import { getVkMobileRedirectUris } from '@/lib/server/auth/env'
import { ensureOAuthUser } from '@/lib/server/auth/oauth-users'
import { createVkSession, resolveVkIdentityFromCode, VkAuthError } from '@/lib/server/auth/vk'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { loadCachedPrivateProfile } from '@/lib/server/profile'
import { enforceRateLimit } from '@/lib/server/rate-limit'
import { logSecurityEventSafely } from '@/lib/server/security-events'
import { getAuthValidationErrorMessage, mobileVkLoginPayloadSchema } from '@/lib/server/validation/auth'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0, must-revalidate' }

function jsonError(message: string, code: string, status: number, headers?: HeadersInit) {
  return NextResponse.json(
    { message, code },
    {
      status,
      headers: {
        ...NO_STORE_HEADERS,
        ...headers,
      },
    },
  )
}

export async function POST(request: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit({
      request,
      policy: {
        scope: 'auth_vk_mobile',
        ...getRateLimitPolicies().authLogin,
      },
    })

    if (rateLimit && !rateLimit.allowed) {
      after(async () => {
        await logSecurityEventSafely({
          eventType: 'suspicious_repeated_attempt',
          request,
          metadata: {
            scope: 'auth_vk_mobile_rate_limit',
          },
        })
      })

      return jsonError('Too many login attempts', 'RATE_LIMITED', 429, {
        'Retry-After': String(rateLimit.retryAfterSeconds),
        'X-RateLimit-Limit': String(rateLimit.limit),
        'X-RateLimit-Remaining': String(rateLimit.remaining),
      })
    }

    const payload = await request.json().catch(() => null)
    const parsed = mobileVkLoginPayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return jsonError(getAuthValidationErrorMessage(parsed.error), 'INVALID_PAYLOAD', 400)
    }

    const allowedRedirectUris = getVkMobileRedirectUris()
    if (allowedRedirectUris.length === 0) {
      return jsonError('VK mobile auth is not configured on the server.', 'VK_AUTH_NOT_CONFIGURED', 503)
    }

    if (!allowedRedirectUris.includes(parsed.data.redirectUri)) {
      return jsonError('VK redirect URI is not allowed.', 'VK_REDIRECT_URI_NOT_ALLOWED', 400)
    }

    const identity = await resolveVkIdentityFromCode(parsed.data)

    const userId = await createVkSession(identity, {
      ensureOAuthUser,
      setSession,
    })

    const user = await loadCachedPrivateProfile(userId)
    if (!user) {
      return jsonError('Authenticated user was not found.', 'USER_NOT_FOUND', 500)
    }

    return NextResponse.json(
      { ok: true, user },
      {
        headers: NO_STORE_HEADERS,
      },
    )
  } catch (error) {
    if (error instanceof VkAuthError) {
      if (error.status === 400 || error.status === 401 || error.status === 403) {
        after(async () => {
          await logSecurityEventSafely({
            eventType: 'suspicious_repeated_attempt',
            request,
            metadata: {
              scope: 'auth_vk_mobile_invalid_code',
              code: error.code,
            },
          })
        })
      }

      return jsonError(error.message, error.code, error.status)
    }

    console.error('VK mobile auth error:', error)
    return jsonError('VK mobile login failed.', 'VK_MOBILE_LOGIN_FAILED', 500)
  }
}
