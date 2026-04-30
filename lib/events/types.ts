export const POST_EVENT_TYPES = [
  'impression',
  'view_2s',
  'view_5s',
  'open_comments',
  'open_post',
  'open_profile',
  'hide_post',
] as const

export type PostEventType = (typeof POST_EVENT_TYPES)[number]

export type PostEventPayload = {
  postId: string
  eventType: PostEventType
  value?: number
}

export const POST_EVENT_DEDUPE_MS: Record<PostEventType, number> = {
  impression: 30_000,
  view_2s: 30 * 60_000,
  view_5s: 30 * 60_000,
  open_comments: 3_000,
  open_post: 3_000,
  open_profile: 3_000,
  hide_post: 30 * 60_000,
}

export const POST_EVENT_INTERACTION_TYPES = [
  'view_2s',
  'view_5s',
  'open_comments',
  'open_post',
  'open_profile',
  'hide_post',
] as const satisfies readonly PostEventType[]

export function isPostEventType(value: unknown): value is PostEventType {
  return typeof value === 'string' && POST_EVENT_TYPES.includes(value as PostEventType)
}

export function isUuid(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false
  }

  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export const EVENT_TYPES = ['audio', 'video'] as const
export const EVENT_STATUSES = ['live', 'ended'] as const
export const EVENT_VISIBILITIES = ['public', 'followers', 'private'] as const
export const EVENT_ROLES = ['host', 'speaker', 'listener'] as const
export const MIC_STATUSES = ['muted', 'unmuted'] as const
export const CAMERA_STATUSES = ['on', 'off'] as const

export type EventType = (typeof EVENT_TYPES)[number]
export type EventStatus = (typeof EVENT_STATUSES)[number]
export type EventVisibility = (typeof EVENT_VISIBILITIES)[number]
export type EventRole = (typeof EVENT_ROLES)[number]
export type MicStatus = (typeof MIC_STATUSES)[number]
export type CameraStatus = (typeof CAMERA_STATUSES)[number]

export type ParticipantPermissions = {
  canPublishAudio: boolean
  canPublishVideo: boolean
  canSubscribe: boolean
  canPublishData: boolean
}

export type RealtimeProvider = import('@/lib/realtime/types').RealtimeProvider

export type EventUser = {
  id: string
  username: string
  display_name: string
  avatar_url?: string | null
  avatar_color: string
  avatar_initials: string
}

export interface EventParticipant {
  id: string
  event_id: string
  user_id: string
  role: EventRole
  mic_status: MicStatus
  camera_status: CameraStatus
  hand_raised: boolean
  joined_at: string
  left_at: string | null
  user: EventUser
}

export interface Event {
  id: string
  title: string
  description: string
  host_id: string
  post_id: string | null
  provider_room_id: string | null
  event_type: EventType
  status: EventStatus
  visibility: EventVisibility
  created_at: string
  started_at: string
  ended_at: string | null
  host: EventUser
  speakers_count: number
  listeners_count: number
}

export type LiveEvent = Event

export function isEventType(value: unknown): value is EventType {
  return typeof value === 'string' && EVENT_TYPES.includes(value as EventType)
}

export function isEventVisibility(value: unknown): value is EventVisibility {
  return typeof value === 'string' && EVENT_VISIBILITIES.includes(value as EventVisibility)
}

export function isEventRole(value: unknown): value is EventRole {
  return typeof value === 'string' && EVENT_ROLES.includes(value as EventRole)
}

export function isMicStatus(value: unknown): value is MicStatus {
  return typeof value === 'string' && MIC_STATUSES.includes(value as MicStatus)
}

export function isCameraStatus(value: unknown): value is CameraStatus {
  return typeof value === 'string' && CAMERA_STATUSES.includes(value as CameraStatus)
}
