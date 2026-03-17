import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'

export async function GET(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ users: [] })
    }

    const { searchParams } = new URL(request.url)
    const query = (searchParams.get('q') || '').trim().toLowerCase()
    if (!query) {
      return NextResponse.json({ users: [] })
    }

    const rows = await withDbRetry((db) => db`
      SELECT id, username, display_name, avatar_url, avatar_color, avatar_initials
      FROM users
      WHERE username ILIKE ${`${query}%`}
         OR display_name ILIKE ${`${query}%`}
      ORDER BY
        CASE WHEN username ILIKE ${`${query}%`} THEN 0 ELSE 1 END,
        username ASC
      LIMIT 6
    `)

    return NextResponse.json({ users: rows })
  } catch (error) {
    console.error('User search error:', error)
    return NextResponse.json({ error: 'Failed to search users' }, { status: 500 })
  }
}
