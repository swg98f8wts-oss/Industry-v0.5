import { createHmac, randomInt } from 'node:crypto'
import type { Sql } from 'postgres'
import { withIsolatedDbRetry, withSharedDbRetry } from '@/lib/server/db'
import { getAuthSecret } from '@/lib/server/auth/env'
import { sendTransactionalEmail } from '@/lib/server/email/brevo'
import { readIntegerEnv } from '@/lib/server/env'
import { maskEmail } from '@/lib/server/security-events'

const EMAIL_VERIFICATION_CODE_LENGTH = 6
type VerificationSql = Sql<Record<string, unknown>>

export type EmailVerificationChallenge = {
  code: string
  codeHash: string
  expiresAt: Date
  expiresInSeconds: number
}

export type EmailVerificationLookup = {
  id: string
  username: string
  display_name: string
  email: string
  session_version: number
  email_verified_at: string | null
}

function getEmailVerificationTtlSeconds() {
  return readIntegerEnv('EMAIL_VERIFICATION_CODE_TTL_SECONDS', 10 * 60) ?? 10 * 60
}

export function getEmailVerificationMaxAttempts() {
  return readIntegerEnv('EMAIL_VERIFICATION_MAX_ATTEMPTS', 6) ?? 6
}

function getEmailVerificationSecret() {
  const secret = getAuthSecret()
  if (secret) return secret
  if (process.env.NODE_ENV !== 'production') return 'industry-dev-email-verification-secret'
  throw new Error('Missing AUTH_SECRET')
}

function createCodeHash(userId: string, email: string, code: string) {
  return createHmac('sha256', getEmailVerificationSecret())
    .update(`${userId}:${email}:${code}`)
    .digest('hex')
}

export function createEmailVerificationChallenge(userId: string, email: string): EmailVerificationChallenge {
  const code = String(randomInt(0, 10 ** EMAIL_VERIFICATION_CODE_LENGTH)).padStart(EMAIL_VERIFICATION_CODE_LENGTH, '0')
  const expiresInSeconds = getEmailVerificationTtlSeconds()
  return {
    code,
    codeHash: createCodeHash(userId, email, code),
    expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
    expiresInSeconds,
  }
}

export async function replacePendingEmailVerificationCode(
  db: VerificationSql,
  input: {
    userId: string
    email: string
    challenge: EmailVerificationChallenge
  },
) {
  await db`
    UPDATE email_verification_codes
    SET consumed_at = COALESCE(consumed_at, NOW()),
        updated_at = NOW()
    WHERE user_id = ${input.userId}
      AND consumed_at IS NULL
  `

  await db`
    INSERT INTO email_verification_codes (
      user_id,
      email,
      code_hash,
      expires_at,
      updated_at
    )
    VALUES (
      ${input.userId},
      ${input.email},
      ${input.challenge.codeHash},
      ${input.challenge.expiresAt.toISOString()},
      NOW()
    )
  `
}

function buildVerificationEmail(input: {
  code: string
  displayName: string
  expiresInSeconds: number
}) {
  const expiresInMinutes = Math.max(1, Math.round(input.expiresInSeconds / 60))
  const safeDisplayName = input.displayName.trim() || 'there'

  return {
    subject: 'Your Industry verification code',
    textContent: `Hi ${safeDisplayName},\n\nYour Industry verification code is ${input.code}.\nIt expires in ${expiresInMinutes} minutes.\n\nIf you did not create this account, you can ignore this email.`,
    htmlContent: `
      <div style="font-family: Arial, sans-serif; color: #111827; line-height: 1.6;">
        <p>Hi ${safeDisplayName},</p>
        <p>Your Industry verification code is:</p>
        <p style="font-size: 28px; font-weight: 700; letter-spacing: 6px; margin: 20px 0;">${input.code}</p>
        <p>This code expires in ${expiresInMinutes} minutes.</p>
        <p>If you did not create this account, you can ignore this email.</p>
      </div>
    `.trim(),
  }
}

export async function sendEmailVerificationCode(input: {
  email: string
  displayName: string
  code: string
  expiresInSeconds: number
}) {
  const emailContent = buildVerificationEmail(input)
  await sendTransactionalEmail({
    to: {
      email: input.email,
      name: input.displayName,
    },
    subject: emailContent.subject,
    htmlContent: emailContent.htmlContent,
    textContent: emailContent.textContent,
  })
}

export async function loadEmailVerificationUser(email: string) {
  const rows = await withSharedDbRetry((db) => db<EmailVerificationLookup[]>`
    SELECT id, username, display_name, email, session_version, email_verified_at
    FROM users
    WHERE lower(email) = ${email}
    LIMIT 1
  `, { attempts: 2, baseDelayMs: 100 })

  return rows[0] ?? null
}

export async function verifyEmailVerificationCode(input: {
  email: string
  code: string
}) {
  const users = await withSharedDbRetry((db) => db`
    SELECT id, username, display_name, email, session_version, email_verified_at
    FROM users
    WHERE lower(email) = ${input.email}
    LIMIT 1
  ` as Promise<EmailVerificationLookup[]>, { attempts: 2, baseDelayMs: 100 })

  if (users.length === 0) {
    return { status: 'not_found' as const }
  }

  const user = users[0]

  if (user.email_verified_at) {
    return { status: 'already_verified' as const }
  }

  const codes = await withSharedDbRetry((db) => db`
    SELECT id, code_hash, attempts, expires_at
    FROM email_verification_codes
    WHERE user_id = ${user.id}
      AND consumed_at IS NULL
    ORDER BY created_at DESC
    LIMIT 1
  ` as Promise<{
    id: string
    code_hash: string
    attempts: number
    expires_at: string
  }[]>, { attempts: 2, baseDelayMs: 100 })

  if (codes.length === 0) {
    return { status: 'missing_code' as const }
  }

  const challenge = codes[0]
  const expiresAt = new Date(challenge.expires_at)
  if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() < Date.now()) {
    await withIsolatedDbRetry((db) => db`
      UPDATE email_verification_codes
      SET consumed_at = NOW(),
          updated_at = NOW()
      WHERE id = ${challenge.id}
    `, { attempts: 2, baseDelayMs: 100 })
    return { status: 'expired' as const }
  }

  const maxAttempts = getEmailVerificationMaxAttempts()
  if (Number(challenge.attempts ?? 0) >= maxAttempts) {
    await withIsolatedDbRetry((db) => db`
      UPDATE email_verification_codes
      SET consumed_at = NOW(),
          updated_at = NOW()
      WHERE id = ${challenge.id}
    `, { attempts: 2, baseDelayMs: 100 })
    return { status: 'too_many_attempts' as const }
  }

  const expectedHash = createCodeHash(user.id, input.email, input.code)
  if (challenge.code_hash !== expectedHash) {
    const nextAttempts = Number(challenge.attempts ?? 0) + 1
    await withIsolatedDbRetry((db) => db`
      UPDATE email_verification_codes
      SET attempts = ${nextAttempts},
          consumed_at = CASE WHEN ${nextAttempts >= maxAttempts} THEN NOW() ELSE consumed_at END,
          updated_at = NOW()
      WHERE id = ${challenge.id}
    `, { attempts: 2, baseDelayMs: 100 })

    return {
      status: nextAttempts >= maxAttempts ? 'too_many_attempts' as const : 'invalid' as const,
    }
  }

  const updatedUsers = await withIsolatedDbRetry((db) => db`
    UPDATE users
    SET email_verified_at = NOW(),
        updated_at = NOW()
    WHERE id = ${user.id}
    RETURNING id, username, display_name, email, session_version, email_verified_at
  ` as Promise<EmailVerificationLookup[]>, { attempts: 2, baseDelayMs: 100 })

  await withIsolatedDbRetry((db) => db`
    UPDATE email_verification_codes
    SET consumed_at = NOW(),
        updated_at = NOW()
    WHERE id = ${challenge.id}
  `, { attempts: 2, baseDelayMs: 100 })

  return {
    status: 'verified' as const,
    user: updatedUsers[0],
  }
}

export function getMaskedVerificationEmail(email: string) {
  return maskEmail(email)
}

export function isMissingEmailVerificationSchemaError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return /email_verified_at|email_verification_codes/i.test(message)
    && /(does not exist|column .* does not exist|relation .* does not exist)/i.test(message)
}
