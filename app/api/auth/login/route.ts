import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { withDbRetry } from '@/lib/db'
import { setSession } from '@/lib/auth'

export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json()

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 })
    }

    const rows = await withDbRetry((db) => db`
      SELECT id, username, display_name, email, password_hash, bio, location, avatar_url, avatar_color, avatar_initials, banner_url, created_at
      FROM users WHERE email = ${email}
    `)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
    }

    const user = rows[0]
    const valid = await bcrypt.compare(password, user.password_hash)

    if (!valid) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
    }

    await setSession(user.id)

    const { password_hash: _, ...safeUser } = user
    return NextResponse.json({ user: safeUser })
  } catch (error) {
    console.error('Login error:', error)
    return NextResponse.json({ error: 'Login failed' }, { status: 500 })
  }
}
