import { NextResponse } from 'next/server'
import { getSession, clearSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'

export async function DELETE() {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    await withDbRetry((db) => db`
      DELETE FROM users
      WHERE id = ${session.userId}
    `)
    await clearSession()
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Delete account error:', error)
    return NextResponse.json({ error: 'Failed to delete account' }, { status: 500 })
  }
}
