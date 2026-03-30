import { withDbRetry } from '@/lib/server/db'

export type FollowStatus = 'none' | 'pending' | 'accepted'

export async function loadFollowStatus(viewerUserId: string | null, targetUserId: string) {
  if (!viewerUserId || viewerUserId === targetUserId) {
    return 'none' as FollowStatus
  }

  const rows = await withDbRetry((db) => db<{ status: FollowStatus }[]>`
    SELECT status
    FROM follows
    WHERE follower_id = ${viewerUserId}
      AND following_id = ${targetUserId}
    LIMIT 1
  `)

  return rows[0]?.status ?? 'none'
}

export async function canViewerAccessUserPosts(viewerUserId: string | null, targetUserId: string) {
  if (viewerUserId && viewerUserId === targetUserId) {
    return true
  }

  const rows = await withDbRetry((db) => db<{ is_private: boolean; is_accepted_follower: boolean }[]>`
    SELECT
      COALESCE(u.is_private, false) as is_private,
      ${
        viewerUserId
          ? db`
            EXISTS (
              SELECT 1
              FROM follows f
              WHERE f.follower_id = ${viewerUserId}
                AND f.following_id = u.id
                AND f.status = 'accepted'
            )
          `
          : db`false`
      } as is_accepted_follower
    FROM users u
    WHERE u.id = ${targetUserId}
    LIMIT 1
  `)

  const row = rows[0]
  if (!row) {
    return false
  }

  return !row.is_private || row.is_accepted_follower
}
