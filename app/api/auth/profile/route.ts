import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { toInt } from '@/lib/normalize'

export async function PUT(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const payload = await request.json()
    const hasAvatarUrl = Object.prototype.hasOwnProperty.call(payload, 'avatarUrl')
    const hasBannerUrl = Object.prototype.hasOwnProperty.call(payload, 'bannerUrl')
    const username = typeof payload.username === 'string' ? payload.username.trim().toLowerCase() : undefined
    const displayName = typeof payload.displayName === 'string' ? payload.displayName.trim() : undefined
    const bio = typeof payload.bio === 'string' ? payload.bio : undefined
    const location = typeof payload.location === 'string' ? payload.location : undefined
    const avatarUrl = hasAvatarUrl ? (payload.avatarUrl || null) : undefined
    const bannerUrl = hasBannerUrl ? (payload.bannerUrl || null) : undefined

    if (username) {
      const existing = await withDbRetry((db) => db`
        SELECT id
        FROM users
        WHERE username = ${username} AND id <> ${session.userId}
        LIMIT 1
      `)

      if (existing.length > 0) {
        return NextResponse.json({ error: 'Username is already in use' }, { status: 409 })
      }
    }

    const rows = await withDbRetry((db) => db`
      WITH updated_user AS (
        UPDATE users
        SET username = COALESCE(${username}, username),
            display_name = COALESCE(${displayName}, display_name),
            bio = COALESCE(${bio}, bio),
            location = COALESCE(${location}, location),
            ${hasAvatarUrl ? db`avatar_url = ${avatarUrl},` : db``}
            ${hasBannerUrl ? db`banner_url = ${bannerUrl},` : db``}
            updated_at = NOW()
        WHERE id = ${session.userId}
        RETURNING id, username, display_name, email, bio, location, avatar_url, avatar_color, avatar_initials, banner_url, created_at
      )
      SELECT uu.*,
             (SELECT COUNT(*) FROM follows WHERE follower_id = uu.id) as following_count,
             (SELECT COUNT(*) FROM follows WHERE following_id = uu.id) as followers_count,
             (SELECT COUNT(*) FROM posts WHERE user_id = uu.id AND is_repost = false) as posts_count
      FROM updated_user uu
    `)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const user = rows[0]
    return NextResponse.json({
      user: {
        ...user,
        following_count: toInt(user.following_count),
        followers_count: toInt(user.followers_count),
        posts_count: toInt(user.posts_count),
      },
    })
  } catch (error) {
    console.error('Profile update error:', error)
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 })
  }
}
