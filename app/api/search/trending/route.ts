import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { withDbRetry, withIsolatedDbRetry } from '@/lib/db'
import { hydrateFeedPosts } from '@/lib/feed/hydrate'
import { toBool, toInt } from '@/lib/normalize'
import { attachMediaToPosts, loadPostMediaByPostIds } from '@/lib/post-media-store'
import { attachPollsToPosts, loadPollsByPostId } from '@/lib/post-polls'
import { attachTagsToPosts, loadTagsByPostIds } from '@/lib/post-tags'
import { getCacheTtls } from '@/lib/server/cache/config'
import { cacheKeys } from '@/lib/server/cache/keys'
import { loadThroughCache } from '@/lib/server/cache/service'
import { observeRoute } from '@/lib/server/observability/request'

type TrendingTagRow = {
  tag: string
  posts_count: number | string
  trend_score: number | string
}

type TrendingPostRow = {
  id: string
  trend_score: number | string
}

type TrendingAccountRow = {
  user_id: string
  posts_count: number | string
  trend_score: number | string
  latest_post_at: string
}

type HydratedTrendingAccountRow = {
  id: string
  username: string
  display_name: string
  avatar_url: string | null
  avatar_color: string
  avatar_initials: string
  is_private: boolean | string | number
  follow_status: string | null
  is_following: boolean | string | number
  followers_count: number | string
  posts_count: number | string
}

type TrendingSnapshot = {
  tags: Array<{
    tag: string
    count: number
  }>
  postIds: string[]
  accountIds: string[]
}

function getLookbackFilter(
  db: Parameters<Parameters<typeof withDbRetry>[0]>[0],
  lookbackDays: number | null,
) {
  return lookbackDays === null
    ? db``
    : db`AND p.created_at >= NOW() - make_interval(days => ${lookbackDays})`
}

async function loadTrendingTags(
  db: Parameters<Parameters<typeof withDbRetry>[0]>[0],
  {
    limit,
    lookbackDays,
    excludeTags = [],
  }: {
    limit: number
    lookbackDays: number | null
    excludeTags?: string[]
  },
) {
  const lookbackFilter = getLookbackFilter(db, lookbackDays)
  const excludeFilter = excludeTags.length > 0
    ? db`AND pt.tag NOT IN ${db(excludeTags)}`
    : db``

  return db<TrendingTagRow[]>`
    SELECT pt.tag,
           COUNT(*)::int as posts_count,
           (
             COUNT(*) * 3
             + COALESCE(SUM(p.likes_count), 0) * 1.2
             + COALESCE(SUM(p.comments_count), 0) * 4
             + COALESCE(SUM(p.reposts_count), 0) * 3
             + COALESCE(SUM(p.bookmarks_count), 0) * 4.5
           )::float8 as trend_score
    FROM post_tags pt
    JOIN posts p ON p.id = pt.post_id
    JOIN users u ON u.id = p.user_id
    WHERE p.is_repost = false
      AND p.community_id IS NULL
      AND p.moderation_status = 'visible'
      AND COALESCE(u.is_private, false) = false
      ${lookbackFilter}
      ${excludeFilter}
    GROUP BY pt.tag
    ORDER BY trend_score DESC, posts_count DESC, pt.tag ASC
    LIMIT ${limit}
  `
}

async function loadTrendingPosts(
  db: Parameters<Parameters<typeof withDbRetry>[0]>[0],
  {
    limit,
    lookbackDays,
    excludePostIds = [],
  }: {
    limit: number
    lookbackDays: number | null
    excludePostIds?: string[]
  },
) {
  const lookbackFilter = getLookbackFilter(db, lookbackDays)
  const excludeFilter = excludePostIds.length > 0
    ? db`AND p.id NOT IN ${db(excludePostIds)}`
    : db``

  return db<TrendingPostRow[]>`
    SELECT p.id,
           (
             COALESCE(p.likes_count, 0) * 1.2
             + COALESCE(p.comments_count, 0) * 4
             + COALESCE(p.reposts_count, 0) * 3
             + COALESCE(p.bookmarks_count, 0) * 4.5
           )::float8 as trend_score
    FROM posts p
    JOIN users u ON u.id = p.user_id
    WHERE p.is_repost = false
      AND p.community_id IS NULL
      AND p.moderation_status = 'visible'
      AND COALESCE(u.is_private, false) = false
      ${lookbackFilter}
      ${excludeFilter}
    ORDER BY trend_score DESC, p.created_at DESC, p.id DESC
    LIMIT ${limit}
  `
}

async function loadTrendingAccounts(
  db: Parameters<Parameters<typeof withDbRetry>[0]>[0],
  {
    limit,
    lookbackDays,
    excludeUserIds = [],
  }: {
    limit: number
    lookbackDays: number | null
    excludeUserIds?: string[]
  },
) {
  const lookbackFilter = getLookbackFilter(db, lookbackDays)
  const excludeFilter = excludeUserIds.length > 0
    ? db`AND p.user_id NOT IN ${db(excludeUserIds)}`
    : db``

  return db<TrendingAccountRow[]>`
    SELECT p.user_id,
           COUNT(*)::int as posts_count,
           MAX(p.created_at)::text as latest_post_at,
           (
             COUNT(*) * 2
             + COALESCE(SUM(p.likes_count), 0) * 1.2
             + COALESCE(SUM(p.comments_count), 0) * 4
             + COALESCE(SUM(p.reposts_count), 0) * 3
             + COALESCE(SUM(p.bookmarks_count), 0) * 4.5
           )::float8 as trend_score
    FROM posts p
    JOIN users u ON u.id = p.user_id
    WHERE p.is_repost = false
      AND p.community_id IS NULL
      AND p.moderation_status = 'visible'
      AND COALESCE(u.is_private, false) = false
      ${lookbackFilter}
      ${excludeFilter}
    GROUP BY p.user_id
    ORDER BY trend_score DESC, posts_count DESC, latest_post_at DESC, p.user_id ASC
    LIMIT ${limit}
  `
}

async function hydrateTrendingPosts(postIds: string[], userId: string | null) {
  if (postIds.length === 0) {
    return []
  }

  const posts = await withDbRetry((db) => hydrateFeedPosts(db, {
    items: postIds.map((id) => ({ id })),
    userId,
  }))
  const hydratedPostIds = posts.map((post) => post.id)
  const pollsByPostId = await withIsolatedDbRetry((db) => loadPollsByPostId(db, hydratedPostIds, userId))
  const mediaByPostId = await withIsolatedDbRetry((db) => loadPostMediaByPostIds(db, hydratedPostIds))
  const tagsByPostId = await withIsolatedDbRetry((db) => loadTagsByPostIds(db, hydratedPostIds))

  return attachTagsToPosts(
    attachPollsToPosts(attachMediaToPosts(posts, mediaByPostId), pollsByPostId),
    tagsByPostId,
  )
}

async function hydrateTrendingAccounts(accountIds: string[], userId: string | null) {
  if (accountIds.length === 0) {
    return []
  }

  const rows = await withDbRetry((db) => db<HydratedTrendingAccountRow[]>`
    SELECT u.id,
           u.username,
           u.display_name,
           u.avatar_url,
           u.avatar_color,
           u.avatar_initials,
           COALESCE(u.is_private, false) as is_private,
           ${userId ? db`COALESCE(f.status, 'none')` : db`'none'`} as follow_status,
           ${userId ? db`(f.status = 'accepted')` : db`false`} as is_following,
           (
             SELECT COUNT(*)
             FROM follows ff
             WHERE ff.following_id = u.id
               AND ff.status = 'accepted'
           ) as followers_count,
           (
             SELECT COUNT(*)
             FROM posts p
             WHERE p.user_id = u.id
               AND p.is_repost = false
               AND p.community_id IS NULL
               AND p.moderation_status = 'visible'
           ) as posts_count
    FROM users u
    ${userId ? db`
      LEFT JOIN follows f
        ON f.follower_id = ${userId}
       AND f.following_id = u.id
    ` : db``}
    WHERE u.id IN ${db(accountIds)}
  `)

  const rowsById = new Map(rows.map((row) => [row.id, row]))
  return accountIds.flatMap((accountId) => {
    const row = rowsById.get(accountId)
    if (!row) {
      return []
    }

    return [{
      id: row.id,
      username: row.username,
      display_name: row.display_name,
      avatar_url: row.avatar_url,
      avatar_color: row.avatar_color,
      avatar_initials: row.avatar_initials,
      bio: '',
      location: '',
      created_at: '',
      is_private: toBool(row.is_private),
      follow_status: (row.follow_status ?? 'none') as 'none' | 'pending' | 'accepted',
      is_following: toBool(row.is_following),
      followers_count: toInt(row.followers_count),
      posts_count: toInt(row.posts_count),
    }]
  })
}

export async function GET() {
  return observeRoute('api.search.trending', async () => {
    try {
      const session = await getSession()
      const userId = session?.userId ?? null
      const snapshot = await loadThroughCache<TrendingSnapshot>(
        cacheKeys.searchTrending(),
        getCacheTtls().searchTrendingSeconds,
        async () => {
          const tagsLimit = 8
          const postsLimit = 6
          const accountsLimit = 8

          return withDbRetry(async (db) => {
            const recentTags = await loadTrendingTags(db, {
              limit: tagsLimit,
              lookbackDays: 14,
            })
            const recentPosts = await loadTrendingPosts(db, {
              limit: postsLimit,
              lookbackDays: 14,
            })
            const recentAccounts = await loadTrendingAccounts(db, {
              limit: accountsLimit,
              lookbackDays: 14,
            })

            const fallbackTags = recentTags.length >= tagsLimit
              ? []
              : await loadTrendingTags(db, {
                  limit: tagsLimit - recentTags.length,
                  lookbackDays: null,
                  excludeTags: recentTags.map((row) => row.tag),
                })
            const fallbackPosts = recentPosts.length >= postsLimit
              ? []
              : await loadTrendingPosts(db, {
                  limit: postsLimit - recentPosts.length,
                  lookbackDays: null,
                  excludePostIds: recentPosts.map((row) => row.id),
                })
            const fallbackAccounts = recentAccounts.length >= accountsLimit
              ? []
              : await loadTrendingAccounts(db, {
                  limit: accountsLimit - recentAccounts.length,
                  lookbackDays: null,
                  excludeUserIds: recentAccounts.map((row) => row.user_id),
                })

            return {
              tags: [...recentTags, ...fallbackTags].map((row) => ({
                tag: `#${String(row.tag)}`,
                count: toInt(row.posts_count),
              })),
              postIds: [...recentPosts, ...fallbackPosts].map((row) => row.id),
              accountIds: [...recentAccounts, ...fallbackAccounts].map((row) => row.user_id),
            } satisfies TrendingSnapshot
          })
        },
        {
          metric: 'search.trending',
        },
      )

      const [posts, accounts] = await Promise.all([
        hydrateTrendingPosts(snapshot.postIds, userId),
        hydrateTrendingAccounts(snapshot.accountIds, userId),
      ])

      return NextResponse.json({
        tags: snapshot.tags,
        posts,
        accounts,
      })
    } catch (error) {
      console.error('Trending search error:', error)
      return NextResponse.json({ error: 'Failed to load trending content' }, { status: 500 })
    }
  })
}
