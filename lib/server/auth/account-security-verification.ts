import { createHmac, randomInt } from 'node:crypto'
import type { Sql } from 'postgres'
import bcrypt from 'bcryptjs'
import { withIsolatedDbRetry, withSharedDbRetry } from '@/lib/server/db'
import { getAuthSecret } from '@/lib/server/auth/env'
import { sendTransactionalEmail } from '@/lib/server/email/brevo'
import { readIntegerEnv } from '@/lib/server/env'
import { maskEmail } from '@/lib/server/security-events'

type VerificationSql = Sql<Record<string, unknown>>
export type AccountSecurityVerificationType = 'email_change' | 'password_change'

type AccountSecurityVerificationRow = {
  id: string
  user_id: string
  verification_type: AccountSecurityVerificationType
  target_email: string | null
  pending_password_hash: string | null
  code_hash: string
  attempts: number
  expires_at: string
}

function getVerificationTtlSeconds() {
  return readIntegerEnv('EMAIL_VERIFICATION_CODE_TTL_SECONDS', 10 * 60) ?? 10 * 60
}

function getVerificationMaxAttempts() {
  return readIntegerEnv('EMAIL_VERIFICATION_MAX_ATTEMPTS', 6) ?? 6
}

function getVerificationSecret() {
  const secret = getAuthSecret()
  if (secret) return secret
  if (process.env.NODE_ENV !== 'production') return 'industry-dev-account-security-secret'
  throw new Error('Missing AUTH_SECRET')
}

function createCodeHash(userId: string, type: AccountSecurityVerificationType, code: string) {
  return createHmac('sha256', getVerificationSecret())
    .update(`${userId}:${type}:${code}`)
    .digest('hex')
}

export function createAccountSecurityChallenge(userId: string, type: AccountSecurityVerificationType) {
  const code = String(randomInt(0, 10 ** 6)).padStart(6, '0')
  const expiresInSeconds = getVerificationTtlSeconds()
  return {
    code,
    codeHash: createCodeHash(userId, type, code),
    expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
    expiresInSeconds,
  }
}

export async function replacePendingAccountSecurityVerification(
  db: VerificationSql,
  input: {
    userId: string
    type: AccountSecurityVerificationType
    targetEmail?: string | null
    pendingPasswordHash?: string | null
    codeHash: string
    expiresAt: Date
  },
) {
  await db`
    UPDATE account_security_verifications
    SET consumed_at = COALESCE(consumed_at, NOW()),
        updated_at = NOW()
    WHERE user_id = ${input.userId}
      AND verification_type = ${input.type}
      AND consumed_at IS NULL
  `

  await db`
    INSERT INTO account_security_verifications (
      user_id,
      verification_type,
      target_email,
      pending_password_hash,
      code_hash,
      expires_at,
      updated_at
    )
    VALUES (
      ${input.userId},
      ${input.type},
      ${input.targetEmail ?? null},
      ${input.pendingPasswordHash ?? null},
      ${input.codeHash},
      ${input.expiresAt.toISOString()},
      NOW()
    )
  `
}

function buildAccountSecurityEmail(input: {
  code: string
  displayName: string
  type: AccountSecurityVerificationType
  expiresInSeconds: number
  targetEmail?: string | null
}) {
  const expiresInMinutes = Math.max(1, Math.round(input.expiresInSeconds / 60))
  const safeDisplayName = input.displayName.trim() || 'there'
  const subject = input.type === 'email_change'
    ? 'Confirm your Industry email change'
    : 'Confirm your Industry password change'
  const actionText = input.type === 'email_change'
    ? `confirm changing your email${input.targetEmail ? ` to ${input.targetEmail}` : ''}`
    : 'confirm changing your password'

  return {
    subject,
    textContent: `Hi ${safeDisplayName},\n\nUse this Industry code to ${actionText}: ${input.code}\n\nIt expires in ${expiresInMinutes} minutes.\nIf you did not request this, you can ignore this email.`,
    htmlContent: `
      <div style="font-family: Arial, sans-serif; color: #111827; line-height: 1.6;">
        <p>Hi ${safeDisplayName},</p>
        <p>Use this Industry code to ${actionText}:</p>
        <p style="font-size: 28px; font-weight: 700; letter-spacing: 6px; margin: 20px 0;">${input.code}</p>
        <p>This code expires in ${expiresInMinutes} minutes.</p>
        <p>If you did not request this, you can ignore this email.</p>
      </div>
    `.trim(),
  }
}

export async function sendAccountSecurityVerificationCode(input: {
  deliveryEmail: string
  displayName: string
  code: string
  type: AccountSecurityVerificationType
  expiresInSeconds: number
  targetEmail?: string | null
}) {
  const content = buildAccountSecurityEmail(input)
  await sendTransactionalEmail({
    to: {
      email: input.deliveryEmail,
      name: input.displayName,
    },
    subject: content.subject,
    htmlContent: content.htmlContent,
    textContent: content.textContent,
  })
}

export function getMaskedAccountSecurityEmail(email: string) {
  return maskEmail(email)
}

export async function loadPendingAccountSecurityVerification(userId: string, type: AccountSecurityVerificationType) {
  const rows = await withSharedDbRetry((db) => db<AccountSecurityVerificationRow[]>`
    SELECT id, user_id, verification_type, target_email, pending_password_hash, code_hash, attempts, expires_at
    FROM account_security_verifications
    WHERE user_id = ${userId}
      AND verification_type = ${type}
      AND consumed_at IS NULL
    ORDER BY created_at DESC
    LIMIT 1
  `, { attempts: 2, baseDelayMs: 100 })

  return rows[0] ?? null
}

export async function verifyAccountSecurityCode(input: {
  userId: string
  type: AccountSecurityVerificationType
  code: string
}) {
  const verification = await loadPendingAccountSecurityVerification(input.userId, input.type)
  if (!verification) {
    return { status: 'missing_code' as const }
  }

  const expiresAt = new Date(verification.expires_at)
  if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() < Date.now()) {
    await withIsolatedDbRetry((db) => db`
      UPDATE account_security_verifications
      SET consumed_at = NOW(),
          updated_at = NOW()
      WHERE id = ${verification.id}
    `, { attempts: 2, baseDelayMs: 100 })
    return { status: 'expired' as const }
  }

  const maxAttempts = getVerificationMaxAttempts()
  if (Number(verification.attempts ?? 0) >= maxAttempts) {
    await withIsolatedDbRetry((db) => db`
      UPDATE account_security_verifications
      SET consumed_at = NOW(),
          updated_at = NOW()
      WHERE id = ${verification.id}
    `, { attempts: 2, baseDelayMs: 100 })
    return { status: 'too_many_attempts' as const }
  }

  const expectedHash = createCodeHash(input.userId, input.type, input.code)
  if (verification.code_hash !== expectedHash) {
    const nextAttempts = Number(verification.attempts ?? 0) + 1
    await withIsolatedDbRetry((db) => db`
      UPDATE account_security_verifications
      SET attempts = ${nextAttempts},
          consumed_at = CASE WHEN ${nextAttempts >= maxAttempts} THEN NOW() ELSE consumed_at END,
          updated_at = NOW()
      WHERE id = ${verification.id}
    `, { attempts: 2, baseDelayMs: 100 })

    return {
      status: nextAttempts >= maxAttempts ? 'too_many_attempts' as const : 'invalid' as const,
    }
  }

  if (input.type === 'email_change') {
    const targetEmail = verification.target_email?.trim().toLowerCase()
    if (!targetEmail) {
      return { status: 'missing_target' as const }
    }

    const updatedUsers = await withIsolatedDbRetry((db) => db`
      UPDATE users
      SET email = ${targetEmail},
          email_verified_at = NOW(),
          updated_at = NOW()
      WHERE id = ${input.userId}
      RETURNING id, username, display_name, email, session_version, email_verified_at
    ` as Promise<Array<Record<string, unknown>>>, { attempts: 2, baseDelayMs: 100 })

    await withIsolatedDbRetry((db) => db`
      UPDATE account_security_verifications
      SET consumed_at = NOW(),
          updated_at = NOW()
      WHERE id = ${verification.id}
    `, { attempts: 2, baseDelayMs: 100 })

    return {
      status: 'verified' as const,
      user: updatedUsers[0],
    }
  }

  const pendingPasswordHash = verification.pending_password_hash
  if (!pendingPasswordHash) {
    return { status: 'missing_target' as const }
  }

  const updatedUsers = await withIsolatedDbRetry((db) => db`
    UPDATE users
    SET password_hash = ${pendingPasswordHash},
        session_version = COALESCE(session_version, 0) + 1,
        updated_at = NOW()
    WHERE id = ${input.userId}
    RETURNING id, username, display_name, email, session_version, email_verified_at
  ` as Promise<Array<Record<string, unknown>>>, { attempts: 2, baseDelayMs: 100 })

  await withIsolatedDbRetry((db) => db`
    UPDATE account_security_verifications
    SET consumed_at = NOW(),
        updated_at = NOW()
    WHERE id = ${verification.id}
  `, { attempts: 2, baseDelayMs: 100 })

  return {
    status: 'verified' as const,
    user: updatedUsers[0],
  }
}

export async function createPasswordChangeHash(newPassword: string) {
  return bcrypt.hash(newPassword, 12)
}

export function isMissingAccountSecuritySchemaError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return /account_security_verifications|is_private|allow_messages|follows.*status/i.test(message)
    && /(does not exist|column .* does not exist|relation .* does not exist)/i.test(message)
}
