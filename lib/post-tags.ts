import postgres from 'postgres'
import { normalizeTag, toDisplayTag } from '@/lib/tags'

type Db = ReturnType<typeof postgres>

export function normalizePostTags(tags: unknown) {
  if (!Array.isArray(tags)) {
    return [] as string[]
  }

  const normalized = new Set<string>()

  for (const tag of tags) {
    if (typeof tag !== 'string') continue
    const value = normalizeTag(tag)
    if (value) {
      normalized.add(value)
    }
  }

  return [...normalized].slice(0, 12)
}

export async function insertPostTags(db: Db, postId: string, tags: string[]) {
  for (const tag of tags) {
    await db`
      INSERT INTO post_tags (post_id, tag)
      VALUES (${postId}, ${tag})
      ON CONFLICT (post_id, tag) DO NOTHING
    `
  }
}

export async function loadTagsByPostIds(db: Db, postIds: string[]) {
  const tagsByPostId = new Map<string, string[]>()
  if (postIds.length === 0) {
    return tagsByPostId
  }

  const rows = await db`
    SELECT post_id, tag
    FROM post_tags
    WHERE post_id IN ${db(postIds)}
    ORDER BY tag ASC
  `

  for (const row of rows as Array<{ post_id: string; tag: string }>) {
    const key = String(row.post_id)
    const existing = tagsByPostId.get(key) || []
    existing.push(toDisplayTag(row.tag))
    tagsByPostId.set(key, existing)
  }

  return tagsByPostId
}

export function attachTagsToPosts<T extends { id: unknown }>(
  posts: T[],
  tagsByPostId: Map<string, string[]>,
) {
  return posts.map((post) => ({
    ...post,
    tags: tagsByPostId.get(String(post.id)) || [],
  }))
}
