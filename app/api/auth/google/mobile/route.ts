import { after, NextRequest, NextResponse } from 'next/server'
import { setSession } from '@/lib/auth'
import {
  createGoogleMobileSession,
  GoogleMobileAuthError,
  type MobileGooglePlatform,
  verifyGoogleIdToken,
} from '@/lib/server/auth/google-mobile'
import { ensureOAuthUser } from '@/lib/server/auth/oauth-users'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { loadCachedPrivateProfile } from '@/lib/server/profile'
import { enforceRateLimit } from '@/lib/server/rate-limit'
import { logSecurityEventSafely } from '@/lib/server/security-events'
import { getAuthValidationErrorMessage, mobileGoogleLoginPayloadSchema } from '@/lib/server/validation/auth'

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
  let platform: MobileGooglePlatform | undefined

  try {
    const rateLimit = await enforceRateLimit({
      request,
      policy: {
        scope: 'auth_google_mobile',
        ...getRateLimitPolicies().authLogin,
      },
    })

    if (rateLimit && !rateLimit.allowed) {
      after(async () => {
        await logSecurityEventSafely({
          eventType: 'suspicious_repeated_attempt',
          request,
          metadata: {
            scope: 'auth_google_mobile_rate_limit',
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
    const parsed = mobileGoogleLoginPayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return jsonError(getAuthValidationErrorMessage(parsed.error), 'INVALID_PAYLOAD', 400)
    }

    platform = parsed.data.platform

    const identity = await verifyGoogleIdToken(parsed.data.idToken, {
      platform,
    })

    const userId = await createGoogleMobileSession(identity, {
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
    if (error instanceof GoogleMobileAuthError) {
      if (error.status === 401 || error.status === 403) {
        after(async () => {
          await logSecurityEventSafely({
            eventType: 'suspicious_repeated_attempt',
            request,
            metadata: {
              scope: 'auth_google_mobile_invalid_token',
              code: error.code,
              platform: platform ?? null,
            },
          })
        })
      }

      return jsonError(error.message, error.code, error.status)
    }

    console.error('Google mobile auth error:', error)
    return jsonError('Google mobile login failed.', 'GOOGLE_MOBILE_LOGIN_FAILED', 500)
  }
}
