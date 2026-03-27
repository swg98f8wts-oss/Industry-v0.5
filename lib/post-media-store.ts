import postgres from 'postgres'
import type { PostMedia } from '@/lib/types'
import { getPrimaryImageUrl, normalizePostMediaType, resolvePostMedia, sortPostMedia } from '@/lib/post-media'

type Db = ReturnType<typeof postgres>

type PostMediaRow = {
  id: string
  post_id: string
  url: string
  media_type: string
  position: number | string
}

export function isMissingPostMediaTableError(error: unknown) {
  if (!error || typeof error !== 'object') {
    return false
  }

  const code = 'code' in error && typeof error.code === 'string' ? error.code : ''
  const message = 'message' in error && typeof error.message === 'string' ? error.message : ''

  return code === '42P01' || message.includes('relation "post_media" does not exist')
}

function toPosition(value: number | string) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export async function loadPostMediaByPostIds(
  db: Db,
  postIds: string[],
) {
  if (postIds.length === 0) {
    return new Map<string, PostMedia[]>()
  }

  let rows: PostMediaRow[]

  try {
    rows = await db<PostMediaRow[]>`
      SELECT id, post_id, url, media_type, position
      FROM post_media
      WHERE post_id IN ${db(postIds)}
      ORDER BY post_id ASC, position ASC, created_at ASC
    `
  } catch (error) {
    if (isMissingPostMediaTableError(error)) {
      return new Map<string, PostMedia[]>()
    }

    throw error
  }

  const mediaByPostId = new Map<string, PostMedia[]>()

  for (const row of rows) {
    const current = mediaByPostId.get(row.post_id) ?? []
    current.push({
      id: row.id,
      url: row.url,
      type: normalizePostMediaType(row.media_type),
      position: toPosition(row.position),
    })
    mediaByPostId.set(row.post_id, current)
  }

  return mediaByPostId
}

export async function insertPostMediaByPostId(
  db: Db,
  postId: string,
  media: PostMedia[],
) {
  if (media.length === 0) {
    return { ok: true as const, persisted: false as const }
  }

  const payload = sortPostMedia(media).map((item, index) => ({
    post_id: postId,
    url: item.url,
    media_type: normalizePostMediaType(item.type),
    position: Number.isFinite(item.position) ? item.position : index,
  }))

  try {
    await db`
      INSERT INTO post_media ${db(payload, 'post_id', 'url', 'media_type', 'position')}
    `

    return { ok: true as const, persisted: true as const }
  } catch (error) {
    if (isMissingPostMediaTableError(error)) {
      return {
        ok: false as const,
        reason: 'missing_table' as const,
      }
    }

    throw error
  }
}

export function attachMediaToPosts<T extends { id: string; image_url: string | null; media?: PostMedia[] }>(
  posts: T[],
  mediaByPostId: Map<string, PostMedia[]>,
) {
  return posts.map((post) => {
    const media = mediaByPostId.get(post.id) ?? resolvePostMedia(post)
    const primaryImageUrl = getPrimaryImageUrl(media)

    return {
      ...post,
      media,
      image_url: primaryImageUrl ?? post.image_url,
    }
  })
}
