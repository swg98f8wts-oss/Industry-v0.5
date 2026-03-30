import { after, NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { invalidateUserProfileCaches } from '@/lib/server/cache/invalidation'
import {
  getMaskedAccountSecurityEmail,
  isMissingAccountSecuritySchemaError,
  verifyAccountSecurityCode,
} from '@/lib/server/auth/account-security-verification'
import { createSecurityNotification } from '@/lib/notifications'
import { withDbRetry } from '@/lib/db'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { logSecurityEventSafely, maskEmail } from '@/lib/server/security-events'
import { getAuthValidationErrorMessage, verifyAccountSecurityCodePayloadSchema } from '@/lib/server/validation/auth'

export async function POST(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const rateLimit = await enforceRateLimit({
      request,
      userId: session.userId,
      policy: {
        scope: 'account_security',
        ...getRateLimitPolicies().accountSecurity,
      },
    })
    if (rateLimit && !rateLimit.allowed) {
      return createRateLimitResponse(rateLimit, 'Too many account security attempts')
    }

    const payload = await request.json().catch(() => null)
    const parsed = verifyAccountSecurityCodePayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getAuthValidationErrorMessage(parsed.error) }, { status: 400 })
    }

    const previousUserRows = await withDbRetry((db) => db`
      SELECT email
      FROM users
      WHERE id = ${session.userId}
      LIMIT 1
    `)
    const previousEmail = String(previousUserRows[0]?.email ?? '')
    const result = await verifyAccountSecurityCode({
      userId: session.userId,
      type: 'email_change',
      code: parsed.data.code,
    })

    if (result.status === 'verified') {
      await invalidateUserProfileCaches({ userIds: [session.userId] })

      after(async () => {
        await logSecurityEventSafely({
          eventType: 'email_changed',
          request,
          userId: session.userId,
          metadata: {
            previous_email_hint: maskEmail(previousEmail),
            next_email_hint: maskEmail(String(result.user.email ?? '')),
          },
        })

        try {
          await withDbRetry((db) =>
            createSecurityNotification(db, {
              recipientUserId: session.userId,
              type: 'security_email_changed',
            }),
          )
        } catch (notificationError) {
          console.error('Email verify notification error:', notificationError)
        }
      })

      return NextResponse.json({
        success: true,
        user: {
          email: String(result.user.email ?? ''),
        },
      })
    }

    if (result.status === 'expired') {
      return NextResponse.json({ error: 'Verification code expired. Request a new one.' }, { status: 400 })
    }

    if (result.status === 'too_many_attempts') {
      after(async () => {
        await logSecurityEventSafely({
          eventType: 'suspicious_repeated_attempt',
          request,
          userId: session.userId,
          metadata: {
            scope: 'account_email_verify_too_many_attempts',
            email_hint: getMaskedAccountSecurityEmail(previousEmail),
          },
        })
      })
      return NextResponse.json({ error: 'Too many incorrect codes. Request a new one.' }, { status: 429 })
    }

    if (result.status === 'missing_code') {
      return NextResponse.json({ error: 'No active verification code. Request a new one.' }, { status: 404 })
    }

    if (result.status === 'missing_target') {
      return NextResponse.json({ error: 'Verification request is incomplete. Request a new one.' }, { status: 400 })
    }

    return NextResponse.json({ error: 'Incorrect verification code' }, { status: 400 })
  } catch (error) {
    if (isMissingAccountSecuritySchemaError(error)) {
      return NextResponse.json({ error: 'Database migration for account security is not applied yet' }, { status: 503 })
    }
    console.error('Email change verify error:', error)
    return NextResponse.json({ error: 'Failed to verify email change' }, { status: 500 })
  }
}
