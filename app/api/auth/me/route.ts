import { NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { toInt } from '@/lib/normalize'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0, must-revalidate' }

export async function GET() {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ user: null }, { headers: NO_STORE_HEADERS })
    }

    const rows = await withDbRetry((db) => db`
      SELECT u.id, u.username, u.display_name, u.email, u.bio, u.location,
             u.avatar_url, u.avatar_color, u.avatar_initials, u.banner_url, u.created_at,
             (SELECT COUNT(*) FROM follows WHERE follower_id = u.id) as following_count,
             (SELECT COUNT(*) FROM follows WHERE following_id = u.id) as followers_count,
             (SELECT COUNT(*) FROM posts WHERE user_id = u.id AND is_repost = false) as posts_count
      FROM users u WHERE u.id = ${session.userId}
    `)

    if (rows.length === 0) {
      return NextResponse.json({ user: null }, { headers: NO_STORE_HEADERS })
    }

    const user = rows[0]
    return NextResponse.json({
      user: {
        ...user,
        following_count: toInt(user.following_count),
        followers_count: toInt(user.followers_count),
        posts_count: toInt(user.posts_count),
      },
    }, { headers: NO_STORE_HEADERS })
  } catch (error) {
    console.error('Auth me error:', error)
    return NextResponse.json({ error: 'Failed to get user' }, { status: 500, headers: NO_STORE_HEADERS })
  }
}
