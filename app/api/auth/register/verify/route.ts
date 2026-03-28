import { after, NextRequest, NextResponse } from 'next/server'
import { setSession } from '@/lib/auth'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import {
  getMaskedVerificationEmail,
  isMissingEmailVerificationSchemaError,
  verifyEmailVerificationCode,
} from '@/lib/server/auth/email-verification'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { logSecurityEventSafely } from '@/lib/server/security-events'
import { getAuthValidationErrorMessage, verifyEmailCodePayloadSchema } from '@/lib/server/validation/auth'

export async function POST(request: NextRequest) {
  try {
    const payload = await request.json().catch(() => null)
    const parsed = verifyEmailCodePayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getAuthValidationErrorMessage(parsed.error) }, { status: 400 })
    }

    const { email, code } = parsed.data

    const rateLimit = await enforceRateLimit({
      request,
      identifierSuffix: email,
      policy: {
        scope: 'auth_verify_email',
        ...getRateLimitPolicies().authVerifyEmail,
      },
    })

    if (rateLimit && !rateLimit.allowed) {
      after(async () => {
        await logSecurityEventSafely({
          eventType: 'suspicious_repeated_attempt',
          request,
          metadata: {
            scope: 'auth_verify_email_rate_limit',
            email_hint: getMaskedVerificationEmail(email),
          },
        })
      })
      return createRateLimitResponse(rateLimit, 'Too many verification attempts')
    }

    const result = await verifyEmailVerificationCode({ email, code })

    if (result.status === 'verified') {
      await setSession(String(result.user.id), {
        sessionVersion: Number(result.user.session_version ?? 0),
      })

      return NextResponse.json({
        user: {
          id: result.user.id,
          username: result.user.username,
          display_name: result.user.display_name,
          email: result.user.email,
        },
      })
    }

    if (result.status === 'already_verified') {
      return NextResponse.json({ error: 'Email is already verified' }, { status: 409 })
    }

    if (result.status === 'expired') {
      return NextResponse.json({ error: 'Verification code expired. Request a new code.' }, { status: 400 })
    }

    if (result.status === 'too_many_attempts') {
      after(async () => {
        await logSecurityEventSafely({
          eventType: 'suspicious_repeated_attempt',
          request,
          metadata: {
            scope: 'auth_verify_email_too_many_attempts',
            email_hint: getMaskedVerificationEmail(email),
          },
        })
      })
      return NextResponse.json({ error: 'Too many incorrect codes. Request a new one.' }, { status: 429 })
    }

    if (result.status === 'missing_code') {
      return NextResponse.json({ error: 'No active verification code. Request a new one.' }, { status: 404 })
    }

    return NextResponse.json({ error: 'Incorrect verification code' }, { status: 400 })
  } catch (error) {
    if (isMissingEmailVerificationSchemaError(error)) {
      return NextResponse.json({ error: 'Database migration for email verification is not applied yet' }, { status: 503 })
    }
    console.error('Email verification error:', error)
    return NextResponse.json({ error: 'Failed to verify email' }, { status: 500 })
  }
}
