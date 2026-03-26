import { after, NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { createSecurityNotification } from '@/lib/notifications'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { invalidateUserProfileCaches } from '@/lib/server/cache/invalidation'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { logSecurityEventSafely, maskEmail } from '@/lib/server/security-events'
import { getAuthValidationErrorMessage, updateEmailPayloadSchema } from '@/lib/server/validation/auth'

export async function PUT(request: NextRequest) {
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
      after(async () => {
        await logSecurityEventSafely({
          eventType: 'suspicious_repeated_attempt',
          request,
          userId: session.userId,
          metadata: { scope: 'account_security_rate_limit', action: 'change_email' },
        })
      })
      return createRateLimitResponse(rateLimit, 'Too many account security attempts')
    }

    const payload = await request.json().catch(() => null)
    const parsed = updateEmailPayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getAuthValidationErrorMessage(parsed.error) }, { status: 400 })
    }
    const { currentPassword, email } = parsed.data

    const rows = await withDbRetry((db) => db`
      SELECT id, email, password_hash
      FROM users
      WHERE id = ${session.userId}
    `)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const isValid = await bcrypt.compare(currentPassword, rows[0].password_hash as string)
    if (!isValid) {
      return NextResponse.json({ error: 'Current password is incorrect' }, { status: 401 })
    }

    const existing = await withDbRetry((db) => db`
      SELECT id
      FROM users
      WHERE lower(email) = ${email} AND id <> ${session.userId}
      LIMIT 1
    `)

    if (existing.length > 0) {
      return NextResponse.json({ error: 'Email is already in use' }, { status: 409 })
    }

    await withDbRetry((db) => db`
      UPDATE users
      SET email = ${email}, updated_at = NOW()
      WHERE id = ${session.userId}
    `)

    const previousEmail = String(rows[0].email ?? '')
    await invalidateUserProfileCaches({ userIds: [session.userId] })

    after(async () => {
      await logSecurityEventSafely({
        eventType: 'email_changed',
        request,
        userId: session.userId,
        metadata: {
          previous_email_hint: maskEmail(previousEmail),
          next_email_hint: maskEmail(email),
        },
      })

      try {
        await withDbRetry((db) =>
          createSecurityNotification(db, {
            recipientUserId: session.userId,
            type: 'security_email_changed',
          })
        )
      } catch (notificationError) {
        console.error('Email change notification error:', notificationError)
      }
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Email update error:', error)
    return NextResponse.json({ error: 'Failed to update email' }, { status: 500 })
  }
}
