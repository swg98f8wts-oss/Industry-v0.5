import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'

export async function PUT(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { displayName, bio, location } = await request.json()

    const rows = await withDbRetry((db) => db`
      WITH updated_user AS (
        UPDATE users
        SET display_name = COALESCE(${displayName}, display_name),
            bio = COALESCE(${bio}, bio),
            location = COALESCE(${location}, location),
            updated_at = NOW()
        WHERE id = ${session.userId}
        RETURNING id, username, display_name, email, bio, location, avatar_color, avatar_initials, banner_url, created_at
      )
      SELECT uu.*,
             (SELECT COUNT(*) FROM follows WHERE follower_id = uu.id) as following_count,
             (SELECT COUNT(*) FROM follows WHERE following_id = uu.id) as followers_count,
             (SELECT COUNT(*) FROM posts WHERE user_id = uu.id AND is_repost = false) as posts_count
      FROM updated_user uu
    `)

    return NextResponse.json({ user: rows[0] })
  } catch (error) {
    console.error('Profile update error:', error)
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 })
  }
}
