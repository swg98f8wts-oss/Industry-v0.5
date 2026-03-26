import { after, NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { withDbRetry } from '@/lib/db'
import { getSession, setSession } from '@/lib/auth'
import { createSecurityNotification } from '@/lib/notifications'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { logSecurityEventSafely } from '@/lib/server/security-events'
import { getAuthValidationErrorMessage, updatePasswordPayloadSchema } from '@/lib/server/validation/auth'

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
          metadata: { scope: 'account_security_rate_limit', action: 'change_password' },
        })
      })
      return createRateLimitResponse(rateLimit, 'Too many account security attempts')
    }

    const payload = await request.json().catch(() => null)
    const parsed = updatePasswordPayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getAuthValidationErrorMessage(parsed.error) }, { status: 400 })
    }
    const { currentPassword, newPassword } = parsed.data

    const rows = await withDbRetry((db) => db`
      SELECT password_hash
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

    const passwordHash = await bcrypt.hash(newPassword, 12)
    const updatedRows = await withDbRetry((db) => db`
      UPDATE users
      SET password_hash = ${passwordHash},
          session_version = COALESCE(session_version, 0) + 1,
          updated_at = NOW()
      WHERE id = ${session.userId}
      RETURNING session_version
    `)
    const sessionVersion = Number(updatedRows[0]?.session_version ?? 0)
    await setSession(session.userId, { sessionVersion })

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
          })
        )
      } catch (notificationError) {
        console.error('Password change notification error:', notificationError)
      }
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Password update error:', error)
    return NextResponse.json({ error: 'Failed to update password' }, { status: 500 })
  }
}
