import { after, NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { getSession } from '@/lib/auth'
import { withIsolatedDbRetry, withSharedDbRetry } from '@/lib/db'
import {
  createAccountSecurityChallenge,
  createPasswordChangeHash,
  getMaskedAccountSecurityEmail,
  isMissingAccountSecuritySchemaError,
  replacePendingAccountSecurityVerification,
  sendAccountSecurityVerificationCode,
} from '@/lib/server/auth/account-security-verification'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { logSecurityEventSafely, maskEmail } from '@/lib/server/security-events'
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
          metadata: { scope: 'account_security_rate_limit', action: 'request_password_change' },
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
    const rows = await withSharedDbRetry((db) => db`
      SELECT email, display_name, password_hash
      FROM users
      WHERE id = ${session.userId}
      LIMIT 1
    `, { attempts: 2, baseDelayMs: 100 })

    if (rows.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const user = rows[0]
    const isValid = await bcrypt.compare(currentPassword, String(user.password_hash))
    if (!isValid) {
      return NextResponse.json({ error: 'Current password is incorrect' }, { status: 401 })
    }

    const pendingPasswordHash = await createPasswordChangeHash(newPassword)
    const challenge = createAccountSecurityChallenge(session.userId, 'password_change')
    await withIsolatedDbRetry(async (db) => {
      await replacePendingAccountSecurityVerification(db, {
        userId: session.userId,
        type: 'password_change',
        pendingPasswordHash,
        codeHash: challenge.codeHash,
        expiresAt: challenge.expiresAt,
      })
      return null
    }, { attempts: 2, baseDelayMs: 100 })

    await sendAccountSecurityVerificationCode({
      deliveryEmail: String(user.email),
      displayName: String(user.display_name ?? ''),
      code: challenge.code,
      type: 'password_change',
      expiresInSeconds: challenge.expiresInSeconds,
    })

    after(async () => {
      await logSecurityEventSafely({
        eventType: 'password_change_requested',
        request,
        userId: session.userId,
        metadata: {
          email_hint: maskEmail(String(user.email ?? '')),
        },
      })
    })

    return NextResponse.json({
      requiresVerification: true,
      maskedEmail: getMaskedAccountSecurityEmail(String(user.email)),
    })
  } catch (error) {
    if (isMissingAccountSecuritySchemaError(error)) {
      return NextResponse.json({ error: 'Database migration for account security is not applied yet' }, { status: 503 })
    }
    console.error('Password change request error:', error)
    return NextResponse.json({ error: 'Failed to request password change' }, { status: 500 })
  }
}
