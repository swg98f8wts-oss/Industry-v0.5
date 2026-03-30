import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { withIsolatedDbRetry, withSharedDbRetry } from '@/lib/db'
import {
  createAccountSecurityChallenge,
  getMaskedAccountSecurityEmail,
  isMissingAccountSecuritySchemaError,
  loadPendingAccountSecurityVerification,
  replacePendingAccountSecurityVerification,
  sendAccountSecurityVerificationCode,
} from '@/lib/server/auth/account-security-verification'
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
      SELECT display_name
      FROM users
      WHERE id = ${session.userId}
      LIMIT 1
    `, { attempts: 2, baseDelayMs: 100 })
    const pending = await loadPendingAccountSecurityVerification(session.userId, 'email_change')

    if (!pending?.target_email) {
      return NextResponse.json({ error: 'No pending email change request' }, { status: 404 })
    }

    const challenge = createAccountSecurityChallenge(session.userId, 'email_change')
    await withIsolatedDbRetry(async (db) => {
      await replacePendingAccountSecurityVerification(db, {
        userId: session.userId,
        type: 'email_change',
        targetEmail: pending.target_email,
        codeHash: challenge.codeHash,
        expiresAt: challenge.expiresAt,
      })
      return null
    }, { attempts: 2, baseDelayMs: 100 })

    await sendAccountSecurityVerificationCode({
      deliveryEmail: pending.target_email,
      displayName: String(userRows[0]?.display_name ?? ''),
      code: challenge.code,
      type: 'email_change',
      expiresInSeconds: challenge.expiresInSeconds,
      targetEmail: pending.target_email,
    })

    return NextResponse.json({
      success: true,
      maskedEmail: getMaskedAccountSecurityEmail(pending.target_email),
    })
  } catch (error) {
    if (isMissingAccountSecuritySchemaError(error)) {
      return NextResponse.json({ error: 'Database migration for account security is not applied yet' }, { status: 503 })
    }
    console.error('Email change resend error:', error)
    return NextResponse.json({ error: 'Failed to resend email change code' }, { status: 500 })
  }
}
