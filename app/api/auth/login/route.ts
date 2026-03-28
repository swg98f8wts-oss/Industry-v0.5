import { after, NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { withSharedDbRetry } from '@/lib/db'
import { setSession } from '@/lib/auth'
import { clearFailedLoginAttempts, getFailedLoginLockState, recordFailedLoginAttempt } from '@/lib/server/auth/login-protection'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { logSecurityEventSafely, maskEmail } from '@/lib/server/security-events'
import { getMaskedVerificationEmail, isMissingEmailVerificationSchemaError } from '@/lib/server/auth/email-verification'
import { getAuthValidationErrorMessage, loginPayloadSchema } from '@/lib/server/validation/auth'

export async function POST(request: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit({
      request,
      policy: {
        scope: 'auth_login',
        ...getRateLimitPolicies().authLogin,
      },
    })
    if (rateLimit && !rateLimit.allowed) {
      after(async () => {
        await logSecurityEventSafely({
          eventType: 'suspicious_repeated_attempt',
          request,
          metadata: { scope: 'auth_login_rate_limit' },
        })
      })
      return createRateLimitResponse(rateLimit, 'Too many login attempts')
    }

    const payload = await request.json().catch(() => null)
    const parsed = loginPayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getAuthValidationErrorMessage(parsed.error) }, { status: 400 })
    }
    const { email, password } = parsed.data

    const lockState = await getFailedLoginLockState(email)
    if (lockState.locked) {
      after(async () => {
        await logSecurityEventSafely({
          eventType: 'suspicious_repeated_attempt',
          request,
          metadata: {
            scope: 'auth_login_lock',
            email_hint: maskEmail(email),
          },
        })
      })

      return NextResponse.json(
        { error: 'Too many login attempts. Please try again later.' },
        {
          status: 429,
          headers: {
            'Retry-After': String(lockState.retryAfterSeconds),
          },
        },
      )
    }

    const rows = await withSharedDbRetry((db) => db`
      SELECT id, username, display_name, email, password_hash, bio, location, avatar_url, avatar_color, avatar_initials, banner_url, created_at, session_version, email_verified_at
      FROM users
      WHERE lower(email) = ${email}
    `, { attempts: 2, baseDelayMs: 100 })

    if (rows.length === 0) {
      const failureState = await recordFailedLoginAttempt(email)
      after(async () => {
        await logSecurityEventSafely({
          eventType: 'failed_login',
          request,
          metadata: {
            email_hint: maskEmail(email),
            reason: 'user_not_found',
          },
        })

        if (failureState.locked) {
          await logSecurityEventSafely({
            eventType: 'suspicious_repeated_attempt',
            request,
            metadata: {
              scope: 'auth_login_lock_triggered',
              email_hint: maskEmail(email),
            },
          })
        }
      })

      if (failureState.locked) {
        return NextResponse.json({ error: 'Too many login attempts. Please try again later.' }, { status: 429 })
      }

      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
    }

    const user = rows[0]
    const valid = await bcrypt.compare(password, user.password_hash)

    if (!valid) {
      const failureState = await recordFailedLoginAttempt(email)
      after(async () => {
        await logSecurityEventSafely({
          eventType: 'failed_login',
          request,
          userId: String(user.id),
          metadata: {
            email_hint: maskEmail(email),
            reason: 'password_mismatch',
          },
        })

        if (failureState.locked) {
          await logSecurityEventSafely({
            eventType: 'suspicious_repeated_attempt',
            request,
            userId: String(user.id),
            metadata: {
              scope: 'auth_login_lock_triggered',
              email_hint: maskEmail(email),
            },
          })
        }
      })

      if (failureState.locked) {
        return NextResponse.json({ error: 'Too many login attempts. Please try again later.' }, { status: 429 })
      }

      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
    }

    if (!user.email_verified_at) {
      await clearFailedLoginAttempts(email)
      return NextResponse.json(
        {
          error: 'Verify your email before signing in',
          code: 'EMAIL_NOT_VERIFIED',
          email,
          maskedEmail: getMaskedVerificationEmail(email),
        },
        { status: 403 },
      )
    }

    await clearFailedLoginAttempts(email)
    await setSession(String(user.id), { sessionVersion: Number(user.session_version ?? 0) })

    const { password_hash: _, session_version: __, ...safeUser } = user
    return NextResponse.json({ user: safeUser })
  } catch (error) {
    if (isMissingEmailVerificationSchemaError(error)) {
      return NextResponse.json({ error: 'Database migration for email verification is not applied yet' }, { status: 503 })
    }
    console.error('Login error:', error)
    return NextResponse.json({ error: 'Login failed' }, { status: 500 })
  }
}
