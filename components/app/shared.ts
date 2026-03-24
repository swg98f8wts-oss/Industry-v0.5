"use client"

import type { Post } from "@/lib/types"

export const FOR_YOU_FEED_KEY = "/api/posts?tab=for-you"
export const FOLLOWING_FEED_KEY = "/api/posts?tab=following"

export type PostsResponse = {
  posts: Post[]
  nextCursor?: string | null
}

export const fetcher = async (url: string) => {
  const res = await fetch(url)
  const data = await res.json().catch(() => null)

  if (!res.ok) {
    const message = data && typeof data.error === "string"
      ? data.error
      : `Request failed with status ${res.status}`
    throw new Error(message)
  }

  return data
}

export function dedupePostsById(posts: Post[]) {
  const seen = new Set<string>()

  return posts.filter((post) => {
    if (seen.has(post.id)) {
      return false
    }

    seen.add(post.id)
    return true
  })
}

export function buildForYouFeedKey(
  cursor?: string | null,
  options?: {
    sessionKey?: string | number | null
  },
) {
  const params: string[] = []

  if (cursor) {
    params.push(`cursor=${encodeURIComponent(cursor)}`)
  }

  if (options?.sessionKey !== undefined && options.sessionKey !== null) {
    params.push(`session=${encodeURIComponent(String(options.sessionKey))}`)
  }

  return params.length > 0 ? `${FOR_YOU_FEED_KEY}&${params.join("&")}` : FOR_YOU_FEED_KEY
}

export const DEFAULT_PRIVACY = {
  privateAccount: false,
  showActivityStatus: true,
  allowMessages: true,
}

export const APP_SHELL_BOTTOM_OFFSET = "calc(96px + env(safe-area-inset-bottom))"
