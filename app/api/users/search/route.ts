import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { toBool } from '@/lib/normalize'

export async function GET(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ users: [] })
    }

    const { searchParams } = new URL(request.url)
    const query = (searchParams.get('q') || '').trim().toLowerCase()
    const full = searchParams.get('full') === '1'
    const limit = full ? 20 : 6
    if (!query) {
      return NextResponse.json({ users: [] })
    }

    const rows = await withDbRetry((db) => db`
      SELECT u.id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials,
             ${full ? db`
               EXISTS (
                 SELECT 1
                 FROM follows f
                 WHERE f.follower_id = ${session.userId}
                   AND f.following_id = u.id
               )
             ` : db`false`} as is_following
      FROM users u
      WHERE u.username ILIKE ${`${query}%`}
         OR u.display_name ILIKE ${`${query}%`}
      ORDER BY
        CASE WHEN u.username ILIKE ${`${query}%`} THEN 0 ELSE 1 END,
        u.username ASC
      LIMIT ${limit}
    `)

    return NextResponse.json({
      users: rows.map((row) => ({
        ...row,
        is_following: toBool(row.is_following),
      })),
    })
  } catch (error) {
    console.error('User search error:', error)
    return NextResponse.json({ error: 'Failed to search users' }, { status: 500 })
  }
}
