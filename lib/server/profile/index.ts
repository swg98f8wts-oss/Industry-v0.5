import { withDbRetry } from '@/lib/server/db'
import { toBool, toInt } from '@/lib/normalize'
import { getCacheTtls } from '@/lib/server/cache/config'
import { cacheKeys } from '@/lib/server/cache/keys'
import { cacheSet, loadThroughCache } from '@/lib/server/cache/service'
import type { User } from '@/lib/types'
import type { FollowStatus } from '@/lib/server/privacy'

type PublicProfileBase = Pick<
  User,
  | 'id'
  | 'username'
  | 'display_name'
  | 'bio'
  | 'location'
  | 'avatar_url'
  | 'avatar_color'
  | 'avatar_initials'
  | 'banner_url'
  | 'created_at'
  | 'following_count'
  | 'followers_count'
  | 'posts_count'
  | 'is_private'
  | 'allow_messages'
>

type PrivateProfileBase = PublicProfileBase & Pick<User, 'email'>

function normalizePublicProfile(row: Record<string, unknown>): PublicProfileBase {
  return {
    id: String(row.id),
    username: String(row.username),
    display_name: String(row.display_name ?? ''),
    bio: String(row.bio ?? ''),
    location: String(row.location ?? ''),
    avatar_url: typeof row.avatar_url === 'string' ? row.avatar_url : null,
    avatar_color: String(row.avatar_color ?? ''),
    avatar_initials: String(row.avatar_initials ?? ''),
    banner_url: typeof row.banner_url === 'string' ? row.banner_url : null,
    created_at: String(row.created_at ?? ''),
    following_count: toInt(row.following_count),
    followers_count: toInt(row.followers_count),
    posts_count: toInt(row.posts_count),
    is_private: toBool(row.is_private),
    allow_messages: toBool(row.allow_messages),
  }
}

function normalizePrivateProfile(row: Record<string, unknown>): PrivateProfileBase {
  return {
    ...normalizePublicProfile(row),
    email: String(row.email ?? ''),
  }
}

async function loadPublicProfileFromDb(where: { userId?: string; username?: string }) {
  const rows = await withDbRetry((db) => {
    if (where.userId) {
      return db`
        SELECT u.id, u.username, u.display_name, u.bio, u.location,
               u.avatar_url, u.avatar_color, u.avatar_initials, u.banner_url, u.created_at,
               u.is_private, u.allow_messages,
               (SELECT COUNT(*) FROM follows WHERE follower_id = u.id AND status = 'accepted') as following_count,
               (SELECT COUNT(*) FROM follows WHERE following_id = u.id AND status = 'accepted') as followers_count,
               (
                 (SELECT COUNT(*) FROM posts WHERE user_id = u.id AND is_repost = false AND community_id IS NULL)
                 + (
                   SELECT COUNT(*)
                   FROM reposts r
                   JOIN posts rp ON rp.id = r.post_id
                   WHERE r.user_id = u.id
                     AND rp.is_repost = false
                     AND rp.community_id IS NULL
                     AND rp.moderation_status = 'visible'
                 )
               ) as posts_count
        FROM users u
        WHERE u.id = ${where.userId}
        LIMIT 1
      `
    }

    return db`
      SELECT u.id, u.username, u.display_name, u.bio, u.location,
             u.avatar_url, u.avatar_color, u.avatar_initials, u.banner_url, u.created_at,
             u.is_private, u.allow_messages,
             (SELECT COUNT(*) FROM follows WHERE follower_id = u.id AND status = 'accepted') as following_count,
             (SELECT COUNT(*) FROM follows WHERE following_id = u.id AND status = 'accepted') as followers_count,
             (
               (SELECT COUNT(*) FROM posts WHERE user_id = u.id AND is_repost = false AND community_id IS NULL)
               + (
                 SELECT COUNT(*)
                 FROM reposts r
                 JOIN posts rp ON rp.id = r.post_id
                 WHERE r.user_id = u.id
                   AND rp.is_repost = false
                   AND rp.community_id IS NULL
                   AND rp.moderation_status = 'visible'
               )
             ) as posts_count
      FROM users u
      WHERE lower(u.username) = lower(${where.username ?? ''})
      LIMIT 1
    `
  })

  return rows[0] ? normalizePublicProfile(rows[0] as Record<string, unknown>) : null
}

export async function loadCachedPublicProfileById(userId: string) {
  const ttlSeconds = getCacheTtls().profileSummarySeconds
  return loadThroughCache<PublicProfileBase | null>(
    cacheKeys.userProfilePublicById(userId),
    ttlSeconds,
    async () => {
      const profile = await loadPublicProfileFromDb({ userId })
      if (profile) {
        await cacheSet(cacheKeys.userProfilePublicByUsername(profile.username), profile, ttlSeconds)
      }
      return profile
    },
    {
      metric: 'profile.public.id',
    },
  )
}

export async function loadCachedPublicProfileByUsername(username: string) {
  const ttlSeconds = getCacheTtls().profileSummarySeconds
  return loadThroughCache<PublicProfileBase | null>(
    cacheKeys.userProfilePublicByUsername(username),
    ttlSeconds,
    async () => {
      const profile = await loadPublicProfileFromDb({ username })
      if (profile) {
        await cacheSet(cacheKeys.userProfilePublicById(profile.id), profile, ttlSeconds)
      }
      return profile
    },
    {
      metric: 'profile.public.username',
    },
  )
}

export async function loadCachedPrivateProfile(userId: string) {
  const ttlSeconds = getCacheTtls().profileSummarySeconds
  return loadThroughCache<PrivateProfileBase | null>(
    cacheKeys.userProfilePrivate(userId),
    ttlSeconds,
    async () => {
      const rows = await withDbRetry((db) => db`
        SELECT u.id, u.username, u.display_name, u.email, u.bio, u.location,
               u.avatar_url, u.avatar_color, u.avatar_initials, u.banner_url, u.created_at,
               u.is_private, u.allow_messages,
               (SELECT COUNT(*) FROM follows WHERE follower_id = u.id AND status = 'accepted') as following_count,
               (SELECT COUNT(*) FROM follows WHERE following_id = u.id AND status = 'accepted') as followers_count,
               (
                 (SELECT COUNT(*) FROM posts WHERE user_id = u.id AND is_repost = false AND community_id IS NULL)
                 + (
                   SELECT COUNT(*)
                   FROM reposts r
                   JOIN posts rp ON rp.id = r.post_id
                   WHERE r.user_id = u.id
                     AND rp.is_repost = false
                     AND rp.community_id IS NULL
                     AND rp.moderation_status = 'visible'
                 )
               ) as posts_count
        FROM users u
        WHERE u.id = ${userId}
        LIMIT 1
      `)

      const profile = rows[0] ? normalizePrivateProfile(rows[0] as Record<string, unknown>) : null
      if (profile) {
        await cacheSet(cacheKeys.userProfilePublicById(profile.id), {
          id: profile.id,
          username: profile.username,
          display_name: profile.display_name,
          bio: profile.bio,
          location: profile.location,
          is_private: profile.is_private,
          allow_messages: profile.allow_messages,
          avatar_url: profile.avatar_url,
          avatar_color: profile.avatar_color,
          avatar_initials: profile.avatar_initials,
          banner_url: profile.banner_url,
          created_at: profile.created_at,
          following_count: profile.following_count,
          followers_count: profile.followers_count,
          posts_count: profile.posts_count,
        } satisfies PublicProfileBase, ttlSeconds)
        await cacheSet(cacheKeys.userProfilePublicByUsername(profile.username), {
          id: profile.id,
          username: profile.username,
          display_name: profile.display_name,
          bio: profile.bio,
          location: profile.location,
          is_private: profile.is_private,
          allow_messages: profile.allow_messages,
          avatar_url: profile.avatar_url,
          avatar_color: profile.avatar_color,
          avatar_initials: profile.avatar_initials,
          banner_url: profile.banner_url,
          created_at: profile.created_at,
          following_count: profile.following_count,
          followers_count: profile.followers_count,
          posts_count: profile.posts_count,
        } satisfies PublicProfileBase, ttlSeconds)
      }

      return profile
    },
    {
      metric: 'profile.private',
    },
  )
}

export async function loadIsFollowing(viewerUserId: string, targetUserId: string) {
  const rows = await withDbRetry((db) => db`
    SELECT EXISTS (
      SELECT 1
      FROM follows
      WHERE follower_id = ${viewerUserId}
        AND following_id = ${targetUserId}
        AND status = 'accepted'
    ) as is_following
  `)

  return toBool(rows[0]?.is_following)
}

export async function loadFollowStatus(viewerUserId: string, targetUserId: string) {
  const rows = await withDbRetry((db) => db<{ status: FollowStatus }[]>`
    SELECT status
    FROM follows
    WHERE follower_id = ${viewerUserId}
      AND following_id = ${targetUserId}
    LIMIT 1
  `)

  return rows[0]?.status ?? 'none'
}
