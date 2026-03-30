import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { withSharedDbRetry } from '@/lib/db'
import {
  createAccountSecurityChallenge,
  getMaskedAccountSecurityEmail,
  isMissingAccountSecuritySchemaError,
  loadPendingAccountSecurityVerification,
  replacePendingAccountSecurityVerification,
  sendAccountSecurityVerificationCode,
} from '@/lib/server/auth/account-security-verification'
import { withIsolatedDbRetry } from '@/lib/server/db'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'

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

    const userRows = await withSharedDbRetry((db) => db`
      SELECT email, display_name
      FROM users
      WHERE id = ${session.userId}
      LIMIT 1
    `, { attempts: 2, baseDelayMs: 100 })
    const pending = await loadPendingAccountSecurityVerification(session.userId, 'password_change')

    if (!pending?.pending_password_hash) {
      return NextResponse.json({ error: 'No pending password change request' }, { status: 404 })
    }

    const challenge = createAccountSecurityChallenge(session.userId, 'password_change')
    await withIsolatedDbRetry(async (db) => {
      await replacePendingAccountSecurityVerification(db, {
        userId: session.userId,
        type: 'password_change',
        pendingPasswordHash: pending.pending_password_hash,
        codeHash: challenge.codeHash,
        expiresAt: challenge.expiresAt,
      })
      return null
    }, { attempts: 2, baseDelayMs: 100 })

    await sendAccountSecurityVerificationCode({
      deliveryEmail: String(userRows[0]?.email ?? ''),
      displayName: String(userRows[0]?.display_name ?? ''),
      code: challenge.code,
      type: 'password_change',
      expiresInSeconds: challenge.expiresInSeconds,
    })

    return NextResponse.json({
      success: true,
      maskedEmail: getMaskedAccountSecurityEmail(String(userRows[0]?.email ?? '')),
    })
  } catch (error) {
    if (isMissingAccountSecuritySchemaError(error)) {
      return NextResponse.json({ error: 'Database migration for account security is not applied yet' }, { status: 503 })
    }
    console.error('Password change resend error:', error)
    return NextResponse.json({ error: 'Failed to resend password change code' }, { status: 500 })
  }
}
