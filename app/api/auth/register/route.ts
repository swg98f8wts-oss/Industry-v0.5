import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { withDbRetry } from '@/lib/db'
import { setSession } from '@/lib/auth'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { getAuthValidationErrorMessage, registerPayloadSchema } from '@/lib/server/validation/auth'

export async function POST(request: NextRequest) {
  try {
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

    const existing = await withDbRetry((db) => db`
      SELECT id
      FROM users
      WHERE lower(username) = ${username} OR lower(email) = ${email}
    `)
    if (existing.length > 0) {
      return NextResponse.json({ error: 'Username or email already exists' }, { status: 409 })
    }

    const passwordHash = await bcrypt.hash(password, 12)
    const initials = displayName.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
    const colors = ['#64d8cb', '#e8a87c', '#7eb8f7', '#b5a7f5', '#f7c59f', '#ff7e7e', '#a8e6cf']
    const avatarColor = colors[Math.floor(Math.random() * colors.length)]

    const rows = await withDbRetry((db) => db`
      INSERT INTO users (username, display_name, email, password_hash, avatar_initials, avatar_color, updated_at)
      VALUES (${username}, ${displayName}, ${email}, ${passwordHash}, ${initials}, ${avatarColor}, NOW())
      RETURNING id, username, display_name, email, bio, location, avatar_url, avatar_color, avatar_initials, banner_url, created_at, session_version
    `)

    await setSession(String(rows[0].id), { sessionVersion: Number(rows[0].session_version ?? 0) })

    const { session_version: _, ...safeUser } = rows[0]
    return NextResponse.json({ user: safeUser }, { status: 201 })
  } catch (error) {
    console.error('Register error:', error)
    return NextResponse.json({ error: 'Registration failed' }, { status: 500 })
  }
}
