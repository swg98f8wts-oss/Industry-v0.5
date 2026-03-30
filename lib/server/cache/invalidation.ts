import { withDbRetry } from '@/lib/server/db'
import { isCacheEnabled } from '@/lib/server/cache/config'
import { cachePrefixes } from '@/lib/server/cache/keys'
import { cacheDeleteByPrefix } from '@/lib/server/cache/service'

function uniqueIds(ids: Array<string | null | undefined>) {
  return [...new Set(ids.filter((id): id is string => Boolean(id && id.length > 0)))]
}

async function loadUsernamesByIds(userIds: string[]) {
  if (userIds.length === 0) {
    return new Map<string, string>()
  }

  const rows = await withDbRetry((db) => db<{ id: string; username: string }[]>`
    SELECT id, username
    FROM users
    WHERE id IN ${db(userIds)}
  `)

  return new Map(rows.map((row) => [row.id, row.username]))
}

async function loadFollowerIds(userId: string) {
  const rows = await withDbRetry((db) => db<{ follower_id: string }[]>`
    SELECT follower_id
    FROM follows
    WHERE following_id = ${userId}
      AND status = 'accepted'
  `)

  return rows.map((row) => row.follower_id)
}

export async function invalidateFeedCachesForUsers(userIds: Array<string | null | undefined>) {
  if (!isCacheEnabled()) {
    return
  }

  const ids = uniqueIds(userIds)
  await Promise.all(
    ids.flatMap((userId) => [
      cacheDeleteByPrefix(cachePrefixes.feedForYou(userId)),
      cacheDeleteByPrefix(cachePrefixes.feedForYouCandidates(userId)),
      cacheDeleteByPrefix(cachePrefixes.feedFollowing(userId)),
    ]),
  )
}

export async function invalidateGuestForYouFeedCaches() {
  if (!isCacheEnabled()) {
    return
  }

  await Promise.all([
    cacheDeleteByPrefix(cachePrefixes.feedForYou(null)),
    cacheDeleteByPrefix(cachePrefixes.feedForYouCandidates(null)),
  ])
}

export async function invalidateFeedCachesForUserAndFollowers(userId: string) {
  if (!isCacheEnabled()) {
    return
  }

  const followerIds = await loadFollowerIds(userId)
  await invalidateFeedCachesForUsers([userId, ...followerIds])
}

export async function invalidateUserProfileCaches(input: {
  userIds?: string[]
  usernames?: string[]
}) {
  if (!isCacheEnabled()) {
    return
  }

  const userIds = uniqueIds(input.userIds ?? [])
  const usernames = new Set((input.usernames ?? []).map((username) => username.toLowerCase()))

  if (userIds.length > 0) {
    const usernamesById = await loadUsernamesByIds(userIds)
    for (const username of usernamesById.values()) {
      usernames.add(username.toLowerCase())
    }
  }

  await Promise.all([
    ...userIds.flatMap((userId) => [
      cacheDeleteByPrefix(cachePrefixes.userProfilePublicById(userId)),
      cacheDeleteByPrefix(cachePrefixes.userProfilePrivate(userId)),
    ]),
    ...[...usernames].map((username) => cacheDeleteByPrefix(cachePrefixes.userProfilePublicByUsername(username))),
  ])
}
