import { after, NextRequest, NextResponse } from 'next/server'
import { getSession, setSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import {
  getMaskedAccountSecurityEmail,
  isMissingAccountSecuritySchemaError,
  verifyAccountSecurityCode,
} from '@/lib/server/auth/account-security-verification'
import { createSecurityNotification } from '@/lib/notifications'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { logSecurityEventSafely } from '@/lib/server/security-events'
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

    const userRows = await withDbRetry((db) => db`
      SELECT email
      FROM users
      WHERE id = ${session.userId}
      LIMIT 1
    `)
    const result = await verifyAccountSecurityCode({
      userId: session.userId,
      type: 'password_change',
      code: parsed.data.code,
    })

    if (result.status === 'verified') {
      await setSession(session.userId, {
        sessionVersion: Number(result.user.session_version ?? 0),
      })

      after(async () => {
        await logSecurityEventSafely({
          eventType: 'password_changed',
          request,
          userId: session.userId,
          metadata: {
            invalidated_other_sessions: true,
          },
        })

        try {
          await withDbRetry((db) =>
            createSecurityNotification(db, {
              recipientUserId: session.userId,
              type: 'security_password_changed',
            }),
          )
        } catch (notificationError) {
          console.error('Password verify notification error:', notificationError)
        }
      })

      return NextResponse.json({ success: true })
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
            scope: 'account_password_verify_too_many_attempts',
            email_hint: getMaskedAccountSecurityEmail(String(userRows[0]?.email ?? '')),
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
    console.error('Password change verify error:', error)
    return NextResponse.json({ error: 'Failed to verify password change' }, { status: 500 })
  }
}
