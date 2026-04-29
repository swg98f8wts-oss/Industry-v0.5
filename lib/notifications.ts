import postgres from 'postgres'
import { toBool, toInt } from '@/lib/normalize'
import { normalizeExpoPushToken, sendPush } from '@/lib/push'

type Db = ReturnType<typeof postgres>

export type AppNotificationType =
  | 'follow'
  | 'like'
  | 'comment'
  | 'mention'
  | 'security_email_changed'
  | 'security_password_changed'

const MENTION_REGEX = /(^|\s)@([a-zA-Z0-9_]+)/g

function shouldReceiveNotification({
  mode,
  followsActor,
  enabled,
}: {
  mode: string
  followsActor: boolean
  enabled: boolean
}) {
  if (mode === 'off') return false
  if (mode === 'enabled') return true
  if (mode === 'all') return followsActor
  if (mode === 'selected') return enabled

  return followsActor
}

function getPushCopy(type: AppNotificationType) {
  switch (type) {
    case 'follow':
      return {
        title: 'Новый подписчик',
        body: 'На вас подписались в Industry.',
      }
    case 'like':
      return {
        title: 'Новый лайк',
        body: 'Ваш пост лайкнули в Industry.',
      }
    case 'comment':
      return {
        title: 'Новый комментарий',
        body: 'К вашему посту оставили комментарий в Industry.',
      }
    case 'mention':
      return {
        title: 'Новое упоминание',
        body: 'Вас упомянули в Industry.',
      }
    case 'security_email_changed':
      return {
        title: 'Email изменён',
        body: 'Email вашего аккаунта Industry был изменён.',
      }
    case 'security_password_changed':
      return {
        title: 'Пароль изменён',
        body: 'Пароль вашего аккаунта Industry был изменён.',
      }
    default:
      return {
        title: 'Новое уведомление',
        body: 'У вас новое уведомление в Industry.',
      }
  }
}

async function sendPushForNotification(token: string | null | undefined, type: AppNotificationType) {
  const normalizedToken = normalizeExpoPushToken(token)
  if (!normalizedToken) {
    return false
  }

  const copy = getPushCopy(type)

  try {
    await sendPush(normalizedToken, copy.title, copy.body)
    return true
  } catch (error) {
    console.error(`${type} push error:`, error)
    return false
  }
}

async function adjustUnreadCount(db: Db, userId: string, delta: number) {
  if (!userId || delta === 0) {
    return
  }

  await db`
    UPDATE users
    SET unread_notifications_count = GREATEST(COALESCE(unread_notifications_count, 0) + ${delta}, 0)
    WHERE id = ${userId}
  `
}

export async function readUnreadNotificationCount(
  db: Db,
  userId: string,
  options: { reconcile?: boolean } = {},
) {
  if (!userId) {
    return 0
  }

  const rows = await db`
    SELECT
      COALESCE(u.unread_notifications_count, 0) as cached_count,
      COALESCE((
        SELECT COUNT(*)::int
        FROM notifications n
        WHERE n.recipient_user_id = ${userId}
          AND n.read_at IS NULL
      ), 0) as actual_count
    FROM users u
    WHERE u.id = ${userId}
    LIMIT 1
  `

  if (rows.length === 0) {
    return 0
  }

  const cachedCount = toInt(rows[0]?.cached_count)
  const actualCount = toInt(rows[0]?.actual_count)

  if (options.reconcile && cachedCount !== actualCount) {
    await db`
      UPDATE users
      SET unread_notifications_count = ${actualCount}
      WHERE id = ${userId}
    `
  }

  return actualCount
}

export function extractMentionUsernames(content: string) {
  const matches = new Set<string>()

  for (const match of content.matchAll(MENTION_REGEX)) {
    const username = match[2]?.trim().toLowerCase()
    if (username) {
      matches.add(username)
    }
  }

  return [...matches].slice(0, 20)
}

async function canReceiveNotification(db: Db, recipientUserId: string, actorUserId: string) {
  if (!recipientUserId || !actorUserId || recipientUserId === actorUserId) {
    return false
  }

  const rows = await db`
    SELECT COALESCE(ns.mode, 'enabled') as mode,
           EXISTS (
             SELECT 1
             FROM notification_watchlist nw
             WHERE nw.user_id = ${recipientUserId}
               AND nw.target_user_id = ${actorUserId}
           ) as enabled,
           EXISTS (
             SELECT 1
             FROM follows f
             WHERE f.follower_id = ${recipientUserId}
               AND f.following_id = ${actorUserId}
               AND f.status = 'accepted'
           ) as follows_actor
    FROM users u
    LEFT JOIN notification_settings ns ON ns.user_id = u.id
    WHERE u.id = ${recipientUserId}
    LIMIT 1
  `

  if (rows.length === 0) {
    return false
  }

  const mode = String(rows[0].mode ?? 'all')
  const followsActor = toBool(rows[0].follows_actor)
  const enabled = toBool(rows[0].enabled)

  return shouldReceiveNotification({
    mode,
    followsActor,
    enabled,
  })
}

export async function createNotification(
  db: Db,
  {
    recipientUserId,
    actorUserId,
    type,
    postId = null,
    commentId = null,
  }: {
    recipientUserId: string
    actorUserId: string
    type: AppNotificationType
    postId?: string | null
    commentId?: string | null
  },
) {
  if (!(await canReceiveNotification(db, recipientUserId, actorUserId))) {
    return false
  }

  const recipientRows = await db`
    SELECT push_token
    FROM users
    WHERE id = ${recipientUserId}
    LIMIT 1
  `

  await db`
    INSERT INTO notifications (recipient_user_id, actor_user_id, type, post_id, comment_id)
    VALUES (${recipientUserId}, ${actorUserId}, ${type}, ${postId}, ${commentId})
  `
  await adjustUnreadCount(db, recipientUserId, 1)
  await sendPushForNotification((recipientRows[0]?.push_token as string | null | undefined) ?? null, type)

  return true
}

export async function createSecurityNotification(
  db: Db,
  {
    recipientUserId,
    type,
  }: {
    recipientUserId: string
    type: Extract<AppNotificationType, 'security_email_changed' | 'security_password_changed'>
  },
) {
  const recipientRows = await db`
    SELECT push_token
    FROM users
    WHERE id = ${recipientUserId}
    LIMIT 1
  `

  await db`
    INSERT INTO notifications (recipient_user_id, actor_user_id, type, post_id, comment_id)
    VALUES (${recipientUserId}, ${recipientUserId}, ${type}, null, null)
  `
  await adjustUnreadCount(db, recipientUserId, 1)
  await sendPushForNotification((recipientRows[0]?.push_token as string | null | undefined) ?? null, type)
}

export async function deleteLikeNotification(
  db: Db,
  {
    recipientUserId,
    actorUserId,
    postId,
  }: {
    recipientUserId: string
    actorUserId: string
    postId: string
  },
) {
  const rows = await db`
    DELETE FROM notifications
    WHERE recipient_user_id = ${recipientUserId}
      AND actor_user_id = ${actorUserId}
      AND post_id = ${postId}
      AND type = 'like'
    RETURNING read_at
  `

  const unreadDeleted = rows.reduce((count, row) => count + (row.read_at ? 0 : 1), 0)
  await adjustUnreadCount(db, recipientUserId, -unreadDeleted)
}

export async function deleteFollowNotification(
  db: Db,
  {
    recipientUserId,
    actorUserId,
  }: {
    recipientUserId: string
    actorUserId: string
  },
) {
  const rows = await db`
    DELETE FROM notifications
    WHERE recipient_user_id = ${recipientUserId}
      AND actor_user_id = ${actorUserId}
      AND type = 'follow'
    RETURNING read_at
  `

  const unreadDeleted = rows.reduce((count, row) => count + (row.read_at ? 0 : 1), 0)
  await adjustUnreadCount(db, recipientUserId, -unreadDeleted)
}

export async function createMentionNotifications(
  db: Db,
  {
    actorUserId,
    content,
    postId = null,
    commentId = null,
  }: {
    actorUserId: string
    content: string
    postId?: string | null
    commentId?: string | null
  },
) {
  const usernames = extractMentionUsernames(content)
  if (usernames.length === 0) {
    return
  }

  const rows = await db<{ id: string; mode: string; enabled: boolean; follows_actor: boolean; push_token: string | null }[]>`
    SELECT u.id,
           u.push_token,
           COALESCE(ns.mode, 'enabled') as mode,
           EXISTS (
             SELECT 1
             FROM notification_watchlist nw
             WHERE nw.user_id = u.id
               AND nw.target_user_id = ${actorUserId}
           ) as enabled,
           EXISTS (
             SELECT 1
             FROM follows f
             WHERE f.follower_id = u.id
               AND f.following_id = ${actorUserId}
               AND f.status = 'accepted'
           ) as follows_actor
    FROM users u
    LEFT JOIN notification_settings ns ON ns.user_id = u.id
    WHERE lower(u.username) IN ${db(usernames)}
  `

  for (const row of rows) {
    if (!row?.id || row.id === actorUserId) {
      continue
    }

    const mode = String(row.mode ?? 'all')
    const followsActor = toBool(row.follows_actor)
    const enabled = toBool(row.enabled)

    if (!shouldReceiveNotification({ mode, followsActor, enabled })) continue

    await db`
      INSERT INTO notifications (recipient_user_id, actor_user_id, type, post_id, comment_id)
      VALUES (${row.id}, ${actorUserId}, 'mention', ${postId}, ${commentId})
    `
    await adjustUnreadCount(db, row.id, 1)
    await sendPushForNotification(row.push_token, 'mention')
  }
}
