import { toBool, toInt } from '@/lib/normalize'

function toNullableString(value: unknown) {
  return typeof value === 'string' ? value : null
}

export interface NormalizedQuotedPostRow {
  id: string
  content: string
  image_url: string | null
  username: string
  display_name: string
  avatar_url: string | null
  avatar_color: string
  avatar_initials: string
}

export interface NormalizedPostRow {
  id: string
  content: string
  image_url: string | null
  quoted_post_id: string | null
  is_repost: boolean
  original_post_id: string | null
  created_at: string
  user_id: string
  username: string
  display_name: string
  avatar_url: string | null
  avatar_color: string
  avatar_initials: string
  likes_count: number
  comments_count: number
  reposts_count: number
  liked: boolean
  reposted: boolean
  bookmarked: boolean
  bookmarks_count?: number
  community: {
    id: string
    name: string
    visibility: "public" | "restricted" | "private"
  } | null
  quoted_post: NormalizedQuotedPostRow | null
}

export function normalizePostRow(post: Record<string, unknown>): NormalizedPostRow {
  const normalized: NormalizedPostRow = {
    id: String(post.id ?? ''),
    content: String(post.content ?? ''),
    image_url: toNullableString(post.image_url),
    quoted_post_id: toNullableString(post.quoted_post_id),
    is_repost: toBool(post.is_repost),
    original_post_id: toNullableString(post.original_post_id),
    created_at: String(post.created_at ?? ''),
    user_id: String(post.user_id ?? ''),
    username: String(post.username ?? ''),
    display_name: String(post.display_name ?? ''),
    avatar_url: toNullableString(post.avatar_url),
    avatar_color: String(post.avatar_color ?? ''),
    avatar_initials: String(post.avatar_initials ?? ''),
    likes_count: toInt(post.likes_count),
    comments_count: toInt(post.comments_count),
    reposts_count: toInt(post.reposts_count),
    liked: toBool(post.liked),
    reposted: toBool(post.reposted),
    bookmarked: toBool(post.bookmarked),
    community: post.community_id && post.community_name && post.community_visibility
      ? {
          id: String(post.community_id),
          name: String(post.community_name),
          visibility: String(post.community_visibility) as "public" | "restricted" | "private",
        }
      : null,
    quoted_post: post.quoted_id ? {
      id: String(post.quoted_id),
      content: String(post.quoted_content ?? ''),
      image_url: toNullableString(post.quoted_image_url),
      username: String(post.quoted_username ?? ''),
      display_name: String(post.quoted_display_name ?? ''),
      avatar_url: toNullableString(post.quoted_avatar_url),
      avatar_color: String(post.quoted_avatar_color ?? ''),
      avatar_initials: String(post.quoted_avatar_initials ?? ''),
    } : null,
  }

  if (post.bookmarks_count !== undefined) {
    normalized.bookmarks_count = toInt(post.bookmarks_count)
  }

  return normalized
}

export function normalizePostRows(posts: Array<Record<string, unknown>>) {
  return posts.map(normalizePostRow)
}
