import type { Post, PostMedia } from '@/lib/types'

export function normalizePostMediaType(value: unknown): PostMedia['type'] {
  return value === 'video' ? 'video' : 'image'
}

export function sortPostMedia<T extends { position: number }>(media: T[]) {
  return [...media].sort((left, right) => left.position - right.position)
}

export function getLegacyPostMedia(post: Pick<Post, 'image_url'>): PostMedia[] {
  if (!post.image_url) {
    return []
  }

  return [{
    url: post.image_url,
    type: 'image',
    position: 0,
  }]
}

export function resolvePostMedia(post: Pick<Post, 'image_url' | 'media'>): PostMedia[] {
  if (post.media && post.media.length > 0) {
    return sortPostMedia(post.media)
  }

  return getLegacyPostMedia(post)
}

export function getPrimaryImageUrl(media: PostMedia[]) {
  const firstImage = sortPostMedia(media).find((item) => item.type === 'image')
  return firstImage?.url ?? null
}
