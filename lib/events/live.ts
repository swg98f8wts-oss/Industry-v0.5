import type { DatabaseClient } from '@/lib/db'
import { toBool, toInt } from '@/lib/normalize'
import {
  isEventType,
  isEventVisibility,
  isUuid,
  type CameraStatus,
  type Event,
  type EventParticipant,
  type EventRole,
  type EventStatus,
  type EventType,
  type EventUser,
  type EventVisibility,
  type MicStatus,
  type ParticipantPermissions,
} from '@/lib/events/types'

export const EVENT_TITLE_MAX_LENGTH = 120
export const EVENT_DESCRIPTION_MAX_LENGTH = 800
export const EVENT_REPORT_REASON_MAX_LENGTH = 500

export type EventSummaryRow = {
  id: string
  title: string
  description: string | null
  host_id: string
  post_id: string | null
  provider_room_id: string | null
  event_type: EventType
  status: EventStatus
  visibility: EventVisibility
  created_at: string
  started_at: string
  ended_at: string | null
  host_username: string
  host_display_name: string
  host_avatar_url: string | null
  host_avatar_color: string | null
  host_avatar_initials: string | null
  speakers_count: number | string
  listeners_count: number | string
}

export type EventParticipantRow = {
  id: string
  event_id: string
  user_id: string
  role: EventRole
  mic_status: MicStatus
  camera_status: CameraStatus
  hand_raised: boolean | string
  joined_at: string
  left_at: string | null
  username: string
  display_name: string
  avatar_url: string | null
  avatar_color: string | null
  avatar_initials: string | null
}

export type EventMutationRow = {
  id: string
  title: string
  host_id: string
  provider_room_id: string | null
  event_type: EventType
  status: EventStatus
  visibility: EventVisibility
  current_role: EventRole | null
  current_left_at: string | null
}

export type JoinEventRow = {
  id: string
  title: string
  provider_room_id: string | null
  event_type: EventType
  status: EventStatus
  role: EventRole
  display_name: string
  username: string
}

export type CreateEventInput = {
  title: string
  description: string
  event_type: EventType
  visibility: EventVisibility
}

export function normalizeCreateEventPayload(payload: unknown): {
  ok: true
  input: CreateEventInput
} | {
  ok: false
  error: string
} {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, error: 'Invalid event payload' }
  }

  const data = payload as Record<string, unknown>
  const title = typeof data.title === 'string' ? data.title.trim() : ''
  const description = typeof data.description === 'string' ? data.description.trim() : ''
  const eventType = data.event_type ?? data.eventType ?? 'audio'
  const visibility = data.visibility ?? 'public'

  if (!title) {
    return { ok: false, error: 'Event title is required' }
  }

  if (title.length > EVENT_TITLE_MAX_LENGTH) {
    return { ok: false, error: `Event title must be ${EVENT_TITLE_MAX_LENGTH} characters or less` }
  }

  if (description.length > EVENT_DESCRIPTION_MAX_LENGTH) {
    return { ok: false, error: `Event description must be ${EVENT_DESCRIPTION_MAX_LENGTH} characters or less` }
  }

  if (!isEventType(eventType)) {
    return { ok: false, error: 'Invalid event type' }
  }

  if (!isEventVisibility(visibility)) {
    return { ok: false, error: 'Invalid event visibility' }
  }

  return {
    ok: true,
    input: {
      title,
      description,
      event_type: eventType,
      visibility,
    },
  }
}

export function normalizeReportPayload(payload: unknown): {
  ok: true
  reason: string
  targetUserId: string | null
} | {
  ok: false
  error: string
} {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, error: 'Invalid report payload' }
  }

  const data = payload as Record<string, unknown>
  const reason = typeof data.reason === 'string' ? data.reason.trim() : ''
  const targetUserId = data.targetUserId ?? data.target_user_id ?? null

  if (!reason) {
    return { ok: false, error: 'Report reason is required' }
  }

  if (reason.length > EVENT_REPORT_REASON_MAX_LENGTH) {
    return { ok: false, error: `Report reason must be ${EVENT_REPORT_REASON_MAX_LENGTH} characters or less` }
  }

  if (targetUserId !== null && !isUuid(targetUserId)) {
    return { ok: false, error: 'Invalid target user id' }
  }

  return {
    ok: true,
    reason,
    targetUserId,
  }
}

export function calculateParticipantPermissions(
  eventType: EventType,
  role: EventRole | null | undefined,
): ParticipantPermissions {
  const canPublish = role === 'host' || role === 'speaker'

  return {
    canPublishAudio: canPublish,
    canPublishVideo: eventType === 'video' && canPublish,
    canSubscribe: Boolean(role),
    canPublishData: canPublish,
  }
}

export function getEventVisibilityFilter(db: DatabaseClient, viewerUserId: string | null) {
  if (!viewerUserId) {
    return db`AND e.visibility = 'public'`
  }

  return db`
    AND (
      e.visibility = 'public'
      OR e.host_id = ${viewerUserId}
      OR (
        e.visibility = 'followers'
        AND EXISTS (
          SELECT 1
          FROM follows vf
          WHERE vf.follower_id = ${viewerUserId}
            AND vf.following_id = e.host_id
            AND vf.status = 'accepted'
        )
      )
      OR EXISTS (
        SELECT 1
        FROM event_participants evp
        WHERE evp.event_id = e.id
          AND evp.user_id = ${viewerUserId}
      )
    )
  `
}

export function getEventTypeFilter(db: DatabaseClient, eventType: EventType | 'all') {
  return eventType === 'all' ? db`` : db`AND e.event_type = ${eventType}`
}

function mapEventUser(row: {
  id: string
  username: string
  display_name: string
  avatar_url?: string | null
  avatar_color?: string | null
  avatar_initials?: string | null
}): EventUser {
  return {
    id: String(row.id),
    username: String(row.username),
    display_name: String(row.display_name),
    avatar_url: row.avatar_url ?? null,
    avatar_color: row.avatar_color || '#1d9bf0',
    avatar_initials: row.avatar_initials || String(row.display_name || row.username || '?').slice(0, 2).toUpperCase(),
  }
}

export function mapEventSummaryRow(row: EventSummaryRow): Event {
  return {
    id: String(row.id),
    title: String(row.title),
    description: row.description ?? '',
    host_id: String(row.host_id),
    post_id: row.post_id ?? null,
    provider_room_id: row.provider_room_id ?? null,
    event_type: row.event_type,
    status: row.status,
    visibility: row.visibility,
    created_at: String(row.created_at),
    started_at: String(row.started_at),
    ended_at: row.ended_at ? String(row.ended_at) : null,
    host: mapEventUser({
      id: row.host_id,
      username: row.host_username,
      display_name: row.host_display_name,
      avatar_url: row.host_avatar_url,
      avatar_color: row.host_avatar_color,
      avatar_initials: row.host_avatar_initials,
    }),
    speakers_count: toInt(row.speakers_count),
    listeners_count: toInt(row.listeners_count),
  }
}

export function mapParticipantRow(row: EventParticipantRow): EventParticipant {
  return {
    id: String(row.id),
    event_id: String(row.event_id),
    user_id: String(row.user_id),
    role: row.role,
    mic_status: row.mic_status,
    camera_status: row.camera_status,
    hand_raised: toBool(row.hand_raised),
    joined_at: String(row.joined_at),
    left_at: row.left_at ? String(row.left_at) : null,
    user: mapEventUser({
      id: row.user_id,
      username: row.username,
      display_name: row.display_name,
      avatar_url: row.avatar_url,
      avatar_color: row.avatar_color,
      avatar_initials: row.avatar_initials,
    }),
  }
}

export async function loadEventSummaries(
  db: DatabaseClient,
  {
    viewerUserId,
    eventType,
    status,
    limit = 40,
  }: {
    viewerUserId: string | null
    eventType: EventType | 'all'
    status?: EventStatus
    limit?: number
  },
) {
  const visibilityFilter = getEventVisibilityFilter(db, viewerUserId)
  const typeFilter = getEventTypeFilter(db, eventType)
  const statusFilter = status ? db`AND e.status = ${status}` : db``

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
    FROM events e
    JOIN users host ON host.id = e.host_id
    LEFT JOIN event_participants ep ON ep.event_id = e.id
    WHERE true
      ${statusFilter}
      ${typeFilter}
      ${visibilityFilter}
    GROUP BY e.id,
             host.username,
             host.display_name,
             host.avatar_url,
             host.avatar_color,
             host.avatar_initials
    ORDER BY
      CASE WHEN e.status = 'live' THEN 0 ELSE 1 END,
      e.started_at DESC,
      e.id DESC
    LIMIT ${limit}
  `

  return rows.map(mapEventSummaryRow)
}

export async function loadEventRoom(
  db: DatabaseClient,
  eventId: string,
  viewerUserId: string | null,
) {
  const visibilityFilter = getEventVisibilityFilter(db, viewerUserId)
  const eventRows = await db<EventSummaryRow[]>`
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
    FROM events e
    JOIN users host ON host.id = e.host_id
    LEFT JOIN event_participants ep ON ep.event_id = e.id
    WHERE e.id = ${eventId}
      ${visibilityFilter}
    GROUP BY e.id,
             host.username,
             host.display_name,
             host.avatar_url,
             host.avatar_color,
             host.avatar_initials
    LIMIT 1
  `

  const event = eventRows[0] ? mapEventSummaryRow(eventRows[0]) : null
  if (!event) {
    return null
  }

  const participantRows = await db<EventParticipantRow[]>`
    SELECT ep.id,
           ep.event_id,
           ep.user_id,
           ep.role,
           ep.mic_status,
           ep.camera_status,
           ep.hand_raised,
           ep.joined_at,
           ep.left_at,
           u.username,
           u.display_name,
           u.avatar_url,
           u.avatar_color,
           u.avatar_initials
    FROM event_participants ep
    JOIN users u ON u.id = ep.user_id
    WHERE ep.event_id = ${eventId}
      AND ep.left_at IS NULL
    ORDER BY
      CASE ep.role WHEN 'host' THEN 0 WHEN 'speaker' THEN 1 ELSE 2 END,
      ep.hand_raised DESC,
      ep.joined_at ASC
  `

  const participants = participantRows.map(mapParticipantRow)
  const currentUserRole = viewerUserId && event.host_id === viewerUserId
    ? 'host'
    : participants.find((participant) => participant.user_id === viewerUserId)?.role ?? null

  return {
    event,
    participants,
    currentUserRole,
    currentUserPermissions: currentUserRole
      ? calculateParticipantPermissions(event.event_type, currentUserRole)
      : null,
  }
}

export async function loadEventInvitePreview(
  db: DatabaseClient,
  eventId: string,
) {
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
    FROM events e
    JOIN users host ON host.id = e.host_id
    LEFT JOIN event_participants ep ON ep.event_id = e.id
    WHERE e.id = ${eventId}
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

export async function loadEventForMutation(
  db: DatabaseClient,
  eventId: string,
  userId: string,
) {
  const rows = await db<EventMutationRow[]>`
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
    LEFT JOIN event_participants ep
      ON ep.event_id = e.id
     AND ep.user_id = ${userId}
    WHERE e.id = ${eventId}
    LIMIT 1
  `

  return rows[0] ?? null
}

export async function loadAccessibleEventForMutation(
  db: DatabaseClient,
  eventId: string,
  userId: string,
) {
  const visibilityFilter = getEventVisibilityFilter(db, userId)
  const rows = await db<EventMutationRow[]>`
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
    LEFT JOIN event_participants ep
      ON ep.event_id = e.id
     AND ep.user_id = ${userId}
    WHERE e.id = ${eventId}
      ${visibilityFilter}
    LIMIT 1
  `

  return rows[0] ?? null
}

export function assertLiveEvent(event: EventMutationRow | null) {
  if (!event) {
    return { ok: false as const, status: 404, error: 'Event not found' }
  }

  if (event.status === 'ended') {
    return { ok: false as const, status: 409, error: 'Event has ended' }
  }

  return { ok: true as const }
}

export function assertHost(event: EventMutationRow | null, userId: string) {
  if (!event) {
    return { ok: false as const, status: 404, error: 'Event not found' }
  }

  if (event.status === 'ended') {
    return { ok: false as const, status: 409, error: 'Event has ended' }
  }

  if (event.host_id !== userId) {
    return { ok: false as const, status: 403, error: 'Only the host can do this' }
  }

  return { ok: true as const }
}
