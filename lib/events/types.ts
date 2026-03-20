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
