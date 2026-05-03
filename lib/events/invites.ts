import crypto from 'node:crypto'

import type { DatabaseClient } from '@/lib/db'
import {
  mapEventSummaryRow,
  type EventMutationRow,
  type EventSummaryRow,
} from '@/lib/events/live'

const EVENT_INVITE_TOKEN_BYTES = 32
const EVENT_INVITE_TTL_HOURS = 24
const EVENT_INVITE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/

function normalizeInviteToken(token: string | null | undefined) {
  const normalized = token?.trim() ?? ''

  return EVENT_INVITE_TOKEN_PATTERN.test(normalized) ? normalized : null
}

export function hashEventInviteToken(token: string) {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex')
}

export function createRawEventInviteToken() {
  return crypto.randomBytes(EVENT_INVITE_TOKEN_BYTES).toString('base64url')
}

export async function createEventInviteToken({
  db,
  eventId,
  hostUserId,
  origin,
}: {
  db: DatabaseClient
  eventId: string
  hostUserId: string
  origin: string
}) {
  const token = createRawEventInviteToken()
  const tokenHash = hashEventInviteToken(token)
  const rows = await db<{ id: string }[]>`
    WITH target_event AS (
      SELECT id
      FROM events
      WHERE id = ${eventId}
        AND host_id = ${hostUserId}
        AND status = 'live'
        AND visibility = 'private'
      LIMIT 1
    )
    INSERT INTO event_invites (
      event_id,
      token_hash,
      created_by_user_id,
      expires_at
    )
    SELECT id,
           ${tokenHash},
           ${hostUserId},
           NOW() + (${EVENT_INVITE_TTL_HOURS} * interval '1 hour')
    FROM target_event
    RETURNING id
  `

  if (rows.length === 0) {
    return null
  }

  return {
    token,
    inviteUrl: `${origin.replace(/\/$/, '')}/events/${eventId}?invite=${encodeURIComponent(token)}`,
  }
}

export async function loadEventInvitePreviewByToken(
  db: DatabaseClient,
  eventId: string,
  token: string | null | undefined,
) {
  const normalizedToken = normalizeInviteToken(token)
  if (!normalizedToken) {
    return null
  }

  const tokenHash = hashEventInviteToken(normalizedToken)
  const rows = await db<EventSummaryRow[]>`
    SELECT e.id,
           e.title,
           e.description,
           e.host_id,
           e.post_id,
           e.provider_room_id,
           e.event_type,
           e.status,
           e.visibility,
           e.created_at,
           e.started_at,
           e.ended_at,
           host.username as host_username,
           host.display_name as host_display_name,
           host.avatar_url as host_avatar_url,
           host.avatar_color as host_avatar_color,
           host.avatar_initials as host_avatar_initials,
           COUNT(ep.id) FILTER (WHERE ep.role IN ('host', 'speaker') AND ep.left_at IS NULL) as speakers_count,
           COUNT(ep.id) FILTER (WHERE ep.role = 'listener' AND ep.left_at IS NULL) as listeners_count
    FROM event_invites ei
    JOIN events e ON e.id = ei.event_id
    JOIN users host ON host.id = e.host_id
    LEFT JOIN event_participants ep ON ep.event_id = e.id
    WHERE ei.event_id = ${eventId}
      AND ei.token_hash = ${tokenHash}
      AND ei.accepted_at IS NULL
      AND ei.expires_at > NOW()
      AND e.status = 'live'
    GROUP BY e.id,
             host.username,
             host.display_name,
             host.avatar_url,
             host.avatar_color,
             host.avatar_initials
    LIMIT 1
  `

  return rows[0] ? mapEventSummaryRow(rows[0]) : null
}

export async function consumeEventInviteToken(
  db: DatabaseClient,
  eventId: string,
  userId: string,
  token: string | null | undefined,
) {
  const normalizedToken = normalizeInviteToken(token)
  if (!normalizedToken) {
    return null
  }

  const tokenHash = hashEventInviteToken(normalizedToken)
  const rows = await db<EventMutationRow[]>`
    WITH consumed_invite AS (
      UPDATE event_invites
      SET accepted_by_user_id = ${userId},
          accepted_at = NOW()
      WHERE event_id = ${eventId}
        AND token_hash = ${tokenHash}
        AND accepted_at IS NULL
        AND expires_at > NOW()
      RETURNING event_id
    )
    SELECT e.id,
           e.title,
           e.host_id,
           e.provider_room_id,
           e.event_type,
           e.status,
           e.visibility,
           ep.role as current_role,
           ep.left_at as current_left_at
    FROM events e
    JOIN consumed_invite ci ON ci.event_id = e.id
    LEFT JOIN event_participants ep
      ON ep.event_id = e.id
     AND ep.user_id = ${userId}
    WHERE e.id = ${eventId}
    LIMIT 1
  `

  return rows[0] ?? null
}
