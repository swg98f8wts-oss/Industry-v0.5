import bcrypt from 'bcryptjs'
import { withDbRetry } from '../db'
import { normalizeEmail } from '../validation/common'

export type OAuthProfile = Record<string, unknown>
export type OAuthUser = {
  id?: string | null
  name?: string | null
  email?: string | null
}

const avatarColors = ['#64d8cb', '#e8a87c', '#7eb8f7', '#b5a7f5', '#f7c59f', '#ff7e7e', '#a8e6cf']

const pickString = (value: unknown) => (typeof value === 'string' && value.trim().length > 0 ? value : undefined)

const humanizeHandle = (value: string) =>
  value
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')

const buildDisplayName = (profile: OAuthProfile, fallback: string, user?: OAuthUser) => {
  const name = pickString(profile.name)
  if (name) return name

  const userName = pickString(user?.name)
  if (userName) return userName

  const firstName = pickString(profile.given_name) || pickString(profile.first_name)
  const lastName = pickString(profile.family_name) || pickString(profile.last_name)
  const combined = [firstName, lastName].filter(Boolean).join(' ').trim()

  return combined || fallback
}

const buildEmail = (profile: OAuthProfile, user?: OAuthUser) => {
  const email = pickString(profile.email) || pickString(user?.email)
  return email ? normalizeEmail(email) : undefined
}

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20)

function buildInitials(name: string) {
  const parts = name.split(' ').filter(Boolean)
  if (parts.length === 0) return 'U'
  return parts.map((word) => word[0]).join('').toUpperCase().slice(0, 2)
}

function isUniqueViolation(error: unknown) {
  if (!error || typeof error !== 'object') return false

  const code = 'code' in error && typeof error.code === 'string' ? error.code : null
  if (code === '23505') return true

  const message = error instanceof Error ? error.message : String(error)
  return /duplicate key|unique constraint/i.test(message)
}

async function ensureUniqueUsername(base: string) {
  let candidate = base
  let suffix = 0

  while (true) {
    const rows = await withDbRetry((db) => db`SELECT id FROM users WHERE username = ${candidate}`)
    if (rows.length === 0) {
      return candidate
    }

    suffix += 1
    candidate = `${base}${suffix}`
  }
}

async function loadLinkedUserId(provider: string, providerAccountId: string) {
  const linked = await withDbRetry((db) => db`
    SELECT user_id
    FROM oauth_accounts
    WHERE provider = ${provider} AND provider_account_id = ${providerAccountId}
    LIMIT 1
  `)

  return linked[0]?.user_id ? String(linked[0].user_id) : null
}

export async function ensureOAuthUser(
  provider: string,
  providerAccountId: string,
  profile: OAuthProfile,
  user?: OAuthUser,
) {
  const email = buildEmail(profile, user)

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const linkedUserId = await loadLinkedUserId(provider, providerAccountId)
    if (linkedUserId) {
      return linkedUserId
    }

    let userId: string | null = null

    if (email) {
      const existing = await withDbRetry((db) => db`
        SELECT id
        FROM users
        WHERE lower(email) = ${email}
        LIMIT 1
      `)

      if (existing.length > 0) {
        userId = String(existing[0].id)
      }
    }

    if (!userId) {
      try {
        const emailHandle = email?.split('@')[0] || ''
        const fallbackName = humanizeHandle(emailHandle) || provider.charAt(0).toUpperCase() + provider.slice(1)
        const baseName = buildDisplayName(profile, fallbackName, user)
        const baseUsername = slugify(baseName) || slugify(emailHandle) || `user${providerAccountId.slice(0, 6)}`
        const username = await ensureUniqueUsername(baseUsername)
        const displayName = baseName || username
        const passwordHash = await bcrypt.hash(`${provider}:${providerAccountId}:${Date.now()}`, 12)
        const avatarInitials = buildInitials(displayName)
        const avatarColor = avatarColors[Math.floor(Math.random() * avatarColors.length)]
        const emailValue = email ?? `${provider}_${providerAccountId}@oauth.local`

        const rows = await withDbRetry((db) => db`
          INSERT INTO users (username, display_name, email, password_hash, email_verified_at, avatar_initials, avatar_color)
          VALUES (${username}, ${displayName}, ${emailValue}, ${passwordHash}, NOW(), ${avatarInitials}, ${avatarColor})
          RETURNING id
        `)

        userId = String(rows[0].id)
      } catch (error) {
        if (attempt < 3 && isUniqueViolation(error)) {
          continue
        }

        throw error
      }
    }

    await withDbRetry((db) => db`
      INSERT INTO oauth_accounts (user_id, provider, provider_account_id)
      VALUES (${userId}, ${provider}, ${providerAccountId})
      ON CONFLICT (provider, provider_account_id) DO NOTHING
    `)

    const linkedAfterInsert = await loadLinkedUserId(provider, providerAccountId)
    if (linkedAfterInsert) {
      return linkedAfterInsert
    }

    if (userId) {
      return userId
    }
  }

  throw new Error(`Failed to ensure OAuth user for ${provider}`)
}
