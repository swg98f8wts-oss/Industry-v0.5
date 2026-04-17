import postgres from 'postgres'
import { toBool, toInt } from '@/lib/normalize'
import { POST_EVENT_DEDUPE_MS, POST_EVENT_INTERACTION_TYPES, type PostEventPayload } from '@/lib/events/types'

type Db = ReturnType<typeof postgres>

type RecordPostEventResult = {
  inserted: boolean | string | number
  deduped: boolean | string | number
  post_exists: boolean | string | number
}

type AuthorEventAggregateRow = {
  author_id: string
  events_count: number | string
}

type PostTypeEventAggregateRow = {
  post_type: string
  events_count: number | string
}

function subtractMs(timestamp: string, ms: number) {
  return new Date(new Date(timestamp).getTime() - ms).toISOString()
}

function buildPostTypeCase(db: Db) {
  return db`
    CASE
      WHEN poll.post_id IS NOT NULL THEN 'poll'
      WHEN p.image_url IS NOT NULL AND p.quoted_post_id IS NOT NULL THEN 'image_quote'
      WHEN p.image_url IS NOT NULL THEN 'image'
      WHEN p.quoted_post_id IS NOT NULL THEN 'quote'
      ELSE 'text'
    END
  `
}

export async function recordPostEvent(
  db: Db,
  {
    userId,
    postId,
    eventType,
    value,
    createdAt = new Date().toISOString(),
  }: PostEventPayload & {
    userId: string
    createdAt?: string
  },
) {
  const dedupeStart = subtractMs(createdAt, POST_EVENT_DEDUPE_MS[eventType])
  const rows = await db<RecordPostEventResult[]>`
    WITH target_post AS (
      SELECT 1
      FROM posts
      WHERE id = ${postId}
      LIMIT 1
    ),
    recent_match AS (
      SELECT 1
      FROM post_events
      WHERE user_id = ${userId}
        AND post_id = ${postId}
        AND event_type = ${eventType}
        AND created_at >= ${dedupeStart}
      LIMIT 1
    ),
    inserted AS (
      INSERT INTO post_events (user_id, post_id, event_type, value)
      SELECT ${userId}, ${postId}, ${eventType}, ${value ?? null}
      WHERE EXISTS (SELECT 1 FROM target_post)
        AND NOT EXISTS (SELECT 1 FROM recent_match)
      RETURNING 1
    )
    SELECT EXISTS (SELECT 1 FROM inserted) as inserted,
           EXISTS (SELECT 1 FROM recent_match) as deduped,
           EXISTS (SELECT 1 FROM target_post) as post_exists
  `

  const result = rows[0]

  return {
    inserted: toBool(result?.inserted),
    deduped: toBool(result?.deduped),
    postExists: toBool(result?.post_exists),
  }
}

export async function loadUserAuthorEventAggregates(db: Db, userId: string) {
  const rows = await db<AuthorEventAggregateRow[]>`
    SELECT p.user_id as author_id,
           COUNT(*) as events_count
    FROM post_events pe
    JOIN posts p ON p.id = pe.post_id
    WHERE pe.user_id = ${userId}
      AND p.community_id IS NULL
      AND pe.event_type IN ${db([...POST_EVENT_INTERACTION_TYPES])}
    GROUP BY p.user_id
    ORDER BY COUNT(*) DESC, p.user_id ASC
  `

  return rows.map((row) => ({
    authorId: row.author_id,
    eventsCount: toInt(row.events_count),
  }))
}

export async function loadUserPostTypeEventAggregates(db: Db, userId: string) {
  const rows = await db<PostTypeEventAggregateRow[]>`
    SELECT ${buildPostTypeCase(db)} as post_type,
           COUNT(*) as events_count
    FROM post_events pe
    JOIN posts p ON p.id = pe.post_id
    LEFT JOIN post_polls poll ON poll.post_id = p.id
    WHERE pe.user_id = ${userId}
      AND p.community_id IS NULL
      AND pe.event_type IN ${db([...POST_EVENT_INTERACTION_TYPES])}
    GROUP BY post_type
    ORDER BY COUNT(*) DESC, post_type ASC
  `

  return rows.map((row) => ({
    postType: row.post_type,
    eventsCount: toInt(row.events_count),
  }))
}
