import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'

export async function PUT(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { currentPassword, email } = await request.json()
    if (!currentPassword || !email) {
      return NextResponse.json({ error: 'Current password and new email are required' }, { status: 400 })
    }

    const rows = await withDbRetry((db) => db`
      SELECT id, password_hash
      FROM users
      WHERE id = ${session.userId}
    `)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const isValid = await bcrypt.compare(currentPassword, rows[0].password_hash as string)
    if (!isValid) {
      return NextResponse.json({ error: 'Current password is incorrect' }, { status: 401 })
    }

    const existing = await withDbRetry((db) => db`
      SELECT id
      FROM users
      WHERE email = ${email} AND id <> ${session.userId}
      LIMIT 1
    `)

    if (existing.length > 0) {
      return NextResponse.json({ error: 'Email is already in use' }, { status: 409 })
    }

    await withDbRetry((db) => db`
      UPDATE users
      SET email = ${email}, updated_at = NOW()
      WHERE id = ${session.userId}
    `)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Email update error:', error)
    return NextResponse.json({ error: 'Failed to update email' }, { status: 500 })
  }
}
