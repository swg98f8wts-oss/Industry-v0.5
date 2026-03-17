import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { withDbRetry } from '@/lib/db'
import { setSession } from '@/lib/auth'

export async function POST(request: NextRequest) {
  try {
    const { username, displayName, email, password } = await request.json()

    if (!username || !displayName || !email || !password) {
      return NextResponse.json({ error: 'All fields are required' }, { status: 400 })
    }

    if (password.length < 6) {
      return NextResponse.json({ error: 'Password must be at least 6 characters' }, { status: 400 })
    }

    const existing = await withDbRetry((db) => db`
      SELECT id FROM users WHERE username = ${username} OR email = ${email}
    `)
    if (existing.length > 0) {
      return NextResponse.json({ error: 'Username or email already exists' }, { status: 409 })
    }

    const passwordHash = await bcrypt.hash(password, 12)
    const initials = displayName.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
    const colors = ['#64d8cb', '#e8a87c', '#7eb8f7', '#b5a7f5', '#f7c59f', '#ff7e7e', '#a8e6cf']
    const avatarColor = colors[Math.floor(Math.random() * colors.length)]

    const rows = await withDbRetry((db) => db`
      INSERT INTO users (username, display_name, email, password_hash, avatar_initials, avatar_color)
      VALUES (${username}, ${displayName}, ${email}, ${passwordHash}, ${initials}, ${avatarColor})
      RETURNING id, username, display_name, email, bio, location, avatar_url, avatar_color, avatar_initials, banner_url, created_at
    `)

    await setSession(rows[0].id)

    return NextResponse.json({ user: rows[0] }, { status: 201 })
  } catch (error) {
    console.error('Register error:', error)
    return NextResponse.json({ error: 'Registration failed' }, { status: 500 })
  }
}
