import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import type { Sql } from 'postgres'
import { withIsolatedDbRetry, withSharedDbRetry } from '@/lib/db'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import {
  createEmailVerificationChallenge,
  getMaskedVerificationEmail,
  isMissingEmailVerificationSchemaError,
  replacePendingEmailVerificationCode,
  sendEmailVerificationCode,
} from '@/lib/server/auth/email-verification'
import { isBrevoConfigured } from '@/lib/server/email/brevo'
import { getAuthValidationErrorMessage, registerPayloadSchema } from '@/lib/server/validation/auth'

function isUniqueViolation(error: unknown) {
  if (!error || typeof error !== 'object') return false

  const code = 'code' in error && typeof error.code === 'string' ? error.code : null
  if (code === '23505') return true

  const message = error instanceof Error ? error.message : String(error)
  return /duplicate key|unique constraint/i.test(message)
}

export async function POST(request: NextRequest) {
  try {
    if (!isBrevoConfigured()) {
      return NextResponse.json({ error: 'Email verification is not configured yet' }, { status: 503 })
    }

    const rateLimit = await enforceRateLimit({
      request,
      policy: {
        scope: 'auth_register',
        ...getRateLimitPolicies().authRegister,
      },
    })
    if (rateLimit && !rateLimit.allowed) {
      return createRateLimitResponse(rateLimit, 'Too many registration attempts')
    }

    const payload = await request.json().catch(() => null)
    const parsed = registerPayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getAuthValidationErrorMessage(parsed.error) }, { status: 400 })
    }
    const { username, displayName, email, password } = parsed.data

    const passwordHash = await bcrypt.hash(password, 12)
    const initials = displayName.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
    const colors = ['#64d8cb', '#e8a87c', '#7eb8f7', '#b5a7f5', '#f7c59f', '#ff7e7e', '#a8e6cf']
    const avatarColor = colors[Math.floor(Math.random() * colors.length)]
    const existingByEmail = await withSharedDbRetry((db) => db`
      SELECT id, email_verified_at
      FROM users
      WHERE lower(email) = ${email}
      LIMIT 1
    ` as Promise<{
      id: string
      email_verified_at: string | null
    }[]>, { attempts: 2, baseDelayMs: 100 })

    const existingByUsername = await withSharedDbRetry((db) => db`
      SELECT id, email_verified_at
      FROM users
      WHERE lower(username) = ${username}
      LIMIT 1
    ` as Promise<{
      id: string
      email_verified_at: string | null
    }[]>, { attempts: 2, baseDelayMs: 100 })

    const emailOwner = existingByEmail[0] ?? null
    const usernameOwner = existingByUsername[0] ?? null

    if (emailOwner?.email_verified_at) {
      return NextResponse.json({ error: 'Email already exists' }, { status: 409 })
    }

    if (usernameOwner && usernameOwner.id !== emailOwner?.id) {
      return NextResponse.json({ error: 'Username already exists' }, { status: 409 })
    }

    let userRow: {
      id: string
      email: string
      display_name: string
    }

    try {
      if (emailOwner) {
        const updatedRows = await withIsolatedDbRetry((db) => db`
          UPDATE users
          SET username = ${username},
              display_name = ${displayName},
              password_hash = ${passwordHash},
              avatar_initials = ${initials},
              avatar_color = ${avatarColor},
              updated_at = NOW()
          WHERE id = ${emailOwner.id}
          RETURNING id, email, display_name
        ` as Promise<{
          id: string
          email: string
          display_name: string
        }[]>, { attempts: 2, baseDelayMs: 100 })
        userRow = updatedRows[0]
      } else {
        const insertedRows = await withIsolatedDbRetry((db) => db`
          INSERT INTO users (
            username,
            display_name,
            email,
            password_hash,
            email_verified_at,
            avatar_initials,
            avatar_color,
            updated_at
          )
          VALUES (
            ${username},
            ${displayName},
            ${email},
            ${passwordHash},
            null,
            ${initials},
            ${avatarColor},
            NOW()
          )
          RETURNING id, email, display_name
        ` as Promise<{
          id: string
          email: string
          display_name: string
        }[]>, { attempts: 2, baseDelayMs: 100 })
        userRow = insertedRows[0]
      }
    } catch (error) {
      if (isUniqueViolation(error)) {
        return NextResponse.json({ error: 'Email or username already exists' }, { status: 409 })
      }
      throw error
    }

    const challenge = createEmailVerificationChallenge(String(userRow.id), email)
    await withIsolatedDbRetry(async (db) => {
      await replacePendingEmailVerificationCode(db as unknown as Sql<Record<string, unknown>>, {
        userId: String(userRow.id),
        email,
        challenge,
      })
      return null
    }, { attempts: 2, baseDelayMs: 100 })

    let deliveryFailed = false
    try {
      await sendEmailVerificationCode({
        email,
        displayName: String(userRow.display_name ?? displayName),
        code: challenge.code,
        expiresInSeconds: challenge.expiresInSeconds,
      })
    } catch (error) {
      deliveryFailed = true
      console.error('Registration verification email send error:', error)
    }

    return NextResponse.json(
      {
        requiresEmailVerification: true,
        email,
        maskedEmail: getMaskedVerificationEmail(email),
        deliveryFailed,
      },
      { status: 201 },
    )
  } catch (error) {
    if (isMissingEmailVerificationSchemaError(error)) {
      return NextResponse.json({ error: 'Database migration for email verification is not applied yet' }, { status: 503 })
    }
    console.error('Register error:', error)
    return NextResponse.json({ error: 'Registration failed' }, { status: 500 })
  }
}
