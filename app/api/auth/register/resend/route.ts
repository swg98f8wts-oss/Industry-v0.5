import { after, NextRequest, NextResponse } from 'next/server'
import type { Sql } from 'postgres'
import { withIsolatedDbRetry } from '@/lib/db'
import {
  createEmailVerificationChallenge,
  getMaskedVerificationEmail,
  isMissingEmailVerificationSchemaError,
  loadEmailVerificationUser,
  replacePendingEmailVerificationCode,
  sendEmailVerificationCode,
} from '@/lib/server/auth/email-verification'
import { isBrevoConfigured } from '@/lib/server/email/brevo'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { logSecurityEventSafely } from '@/lib/server/security-events'
import { getAuthValidationErrorMessage, resendEmailCodePayloadSchema } from '@/lib/server/validation/auth'

export async function POST(request: NextRequest) {
  try {
    if (!isBrevoConfigured()) {
      return NextResponse.json({ error: 'Email verification is not configured yet' }, { status: 503 })
    }

    const payload = await request.json().catch(() => null)
    const parsed = resendEmailCodePayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getAuthValidationErrorMessage(parsed.error) }, { status: 400 })
    }

    const { email } = parsed.data

    const rateLimit = await enforceRateLimit({
      request,
      identifierSuffix: email,
      policy: {
        scope: 'auth_resend_verification',
        ...getRateLimitPolicies().authResendVerification,
      },
    })
    if (rateLimit && !rateLimit.allowed) {
      after(async () => {
        await logSecurityEventSafely({
          eventType: 'suspicious_repeated_attempt',
          request,
          metadata: {
            scope: 'auth_resend_verification_rate_limit',
            email_hint: getMaskedVerificationEmail(email),
          },
        })
      })
      return createRateLimitResponse(rateLimit, 'Too many resend attempts')
    }

    const user = await loadEmailVerificationUser(email)
    if (!user || user.email_verified_at) {
      return NextResponse.json({ success: true })
    }

    const challenge = createEmailVerificationChallenge(String(user.id), email)
    await withIsolatedDbRetry(async (db) => {
      await replacePendingEmailVerificationCode(db as unknown as Sql<Record<string, unknown>>, {
        userId: String(user.id),
        email,
        challenge,
      })
      return null
    }, { attempts: 2, baseDelayMs: 100 })

    try {
      await sendEmailVerificationCode({
        email,
        displayName: user.display_name,
        code: challenge.code,
        expiresInSeconds: challenge.expiresInSeconds,
      })
    } catch (error) {
      console.error('Verification resend email send error:', error)
      return NextResponse.json({ error: 'Could not resend verification code' }, { status: 502 })
    }

    return NextResponse.json({
      success: true,
      maskedEmail: getMaskedVerificationEmail(email),
    })
  } catch (error) {
    if (isMissingEmailVerificationSchemaError(error)) {
      return NextResponse.json({ error: 'Database migration for email verification is not applied yet' }, { status: 503 })
    }
    console.error('Email verification resend error:', error)
    return NextResponse.json({ error: 'Failed to resend verification code' }, { status: 500 })
  }
}
