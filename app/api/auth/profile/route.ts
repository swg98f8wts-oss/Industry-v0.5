import { after, NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { toInt } from '@/lib/normalize'
import { invalidateFeedCachesForUserAndFollowers, invalidateUserProfileCaches } from '@/lib/server/cache/invalidation'
import { getProfileValidationErrorMessage, updateProfilePayloadSchema } from '@/lib/server/validation/profile'

export async function PUT(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const payload = await request.json().catch(() => null)
    const parsed = updateProfilePayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getProfileValidationErrorMessage(parsed.error) }, { status: 400 })
    }

    const hasAvatarUrl = Object.prototype.hasOwnProperty.call(parsed.data, 'avatarUrl')
    const hasBannerUrl = Object.prototype.hasOwnProperty.call(parsed.data, 'bannerUrl')
    const {
      username,
      displayName,
      bio,
      location,
      avatarUrl,
      bannerUrl,
    } = parsed.data
    const nextUsername = username ?? null
    const nextDisplayName = displayName ?? null
    const nextBio = bio ?? null
    const nextLocation = location ?? null
    const nextAvatarUrl = avatarUrl ?? null
    const nextBannerUrl = bannerUrl ?? null
    const currentUserRows = await withDbRetry((db) => db`
      SELECT username
      FROM users
      WHERE id = ${session.userId}
      LIMIT 1
    `)

    const previousUsername = currentUserRows[0]?.username as string | undefined

    if (username) {
      const existing = await withDbRetry((db) => db`
        SELECT id
        FROM users
        WHERE lower(username) = ${username} AND id <> ${session.userId}
        LIMIT 1
      `)

      if (existing.length > 0) {
        return NextResponse.json({ error: 'Username is already in use' }, { status: 409 })
      }
    }

    const rows = await withDbRetry((db) => db`
      WITH updated_user AS (
        UPDATE users
        SET username = COALESCE(${nextUsername}, username),
            display_name = COALESCE(${nextDisplayName}, display_name),
            bio = COALESCE(${nextBio}, bio),
            location = COALESCE(${nextLocation}, location),
            ${hasAvatarUrl ? db`avatar_url = ${nextAvatarUrl},` : db``}
            ${hasBannerUrl ? db`banner_url = ${nextBannerUrl},` : db``}
            updated_at = NOW()
        WHERE id = ${session.userId}
        RETURNING id, username, display_name, email, bio, location, avatar_url, avatar_color, avatar_initials, banner_url, created_at
      )
      SELECT uu.*,
             (SELECT COUNT(*) FROM follows WHERE follower_id = uu.id) as following_count,
             (SELECT COUNT(*) FROM follows WHERE following_id = uu.id) as followers_count,
             (
               (SELECT COUNT(*) FROM posts WHERE user_id = uu.id AND is_repost = false AND community_id IS NULL)
               + (
                 SELECT COUNT(*)
                 FROM reposts r
                 JOIN posts rp ON rp.id = r.post_id
                 WHERE r.user_id = uu.id
                   AND rp.is_repost = false
                   AND rp.community_id IS NULL
                   AND rp.moderation_status = 'visible'
               )
             ) as posts_count
      FROM updated_user uu
    `)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const user = rows[0]
    after(async () => {
      try {
        await invalidateUserProfileCaches({
          userIds: [session.userId],
          usernames: [previousUsername, String(user.username)].filter(
            (username): username is string => typeof username === 'string' && username.length > 0,
          ),
        })
        await invalidateFeedCachesForUserAndFollowers(session.userId)
      } catch (cacheError) {
        console.error('Profile update cache invalidation error:', cacheError)
      }
    })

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
