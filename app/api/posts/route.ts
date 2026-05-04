import { after, NextRequest, NextResponse } from 'next/server'
import { withDbRetry, withIsolatedDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { decodeForYouCursor } from '@/lib/feed/cursor'
import { loadServerForYouFeedPage } from '@/lib/server/feed'
import { getCacheTtls, getRateLimitPolicies } from '@/lib/server/cache/config'
import {
  invalidateFeedCachesForUserAndFollowers,
  invalidateGuestForYouFeedCaches,
  invalidateUserProfileCaches,
} from '@/lib/server/cache/invalidation'
import { cacheKeys } from '@/lib/server/cache/keys'
import { loadThroughCache } from '@/lib/server/cache/service'
import {
  refreshForYouCandidateSet,
  refreshForYouCandidateSetForUserAndFollowers,
  refreshForYouCandidateSets,
} from '@/lib/server/feed/for-you-pipeline'
import { decodeCreatedAtCursor, encodeCreatedAtCursor } from '@/lib/server/pagination'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { observeRoute } from '@/lib/server/observability/request'
import { normalizeSearchQuery, normalizeSearchQueryLower } from '@/lib/server/search'
import { normalizePostRows } from '@/lib/post-row'
import { attachMediaToPosts, insertPostMediaByPostId, loadPostMediaByPostIds } from '@/lib/post-media-store'
import { attachPollsToPosts, loadPollsByPostId } from '@/lib/post-polls'
import { createMentionNotifications } from '@/lib/notifications'
import { attachTagsToPosts, insertPostTags, loadTagsByPostIds, normalizePostTags } from '@/lib/post-tags'
import { loadCommunityViewerState, loadPostAccessContext } from '@/lib/server/communities/service'
import { canViewerAccessUserPosts } from '@/lib/server/privacy'
import { createPostPayloadSchema, getPostValidationErrorMessage } from '@/lib/server/validation/posts'

export async function GET(request: NextRequest) {
  return observeRoute('api.posts', async () => {
    try {
      const session = await getSession()
      const userId = session?.userId || null
      const { searchParams } = new URL(request.url)
      const tab = searchParams.get('tab') || 'for-you'
      const cursorParam = searchParams.get('cursor')
      const profileUserId = searchParams.get('userId')
      const rawSearch = searchParams.get('search')
      const normalizedSearch = normalizeSearchQuery(rawSearch)
      const normalizedSearchLower = normalizeSearchQueryLower(rawSearch)
      const tag = (searchParams.get('tag') || '').trim().replace(/^#/, '').toLowerCase()
      const isRankedForYou = !tag && !normalizedSearch && !profileUserId && tab === 'for-you'
      const requestedLimit = Number(searchParams.get('limit') ?? '')
      const defaultPageSize = isRankedForYou ? 15 : 50
      const maxPageSize = isRankedForYou ? 20 : 50
      const pageSize =
        Number.isFinite(requestedLimit) && requestedLimit > 0
          ? Math.min(Math.floor(requestedLimit), maxPageSize)
          : defaultPageSize
      const decodedForYouCursor = isRankedForYou ? decodeForYouCursor(cursorParam) : null
      const decodedCollectionCursor = isRankedForYou || normalizedSearch ? null : decodeCreatedAtCursor(cursorParam)

      if (profileUserId) {
        const canViewProfilePosts = await canViewerAccessUserPosts(userId, profileUserId)
        if (!canViewProfilePosts) {
          return NextResponse.json({ posts: [], nextCursor: null })
        }
      }

      if (normalizedSearch.length > 120) {
        return NextResponse.json({ error: 'Search query is too long' }, { status: 400 })
      }

      if (cursorParam && !decodedForYouCursor && !decodedCollectionCursor && !normalizedSearch) {
        return NextResponse.json({ error: 'Invalid cursor' }, { status: 400 })
      }

      if (isRankedForYou) {
        let page

        try {
          page = await loadServerForYouFeedPage({
            userId,
            cursor: decodedForYouCursor,
            pageSize,
          })
        } catch (error) {
          if (!userId) {
            throw error
          }

          console.warn('Personalized For You failed, using guest fallback:', error)
          page = await loadServerForYouFeedPage({
            userId: null,
            cursor: decodedForYouCursor,
            pageSize,
          })
        }

        if (!decodedForYouCursor) {
          after(async () => {
            try {
              await refreshForYouCandidateSet(userId)
            } catch (feedWarmError) {
              console.error('For You warmup error:', feedWarmError)
            }
          })
        }

        return NextResponse.json(page)
      }

      const loadCollectionPage = async () => {
        if (normalizedSearch) {
          const rows = await withDbRetry((db) => {
            const containsPattern = `%${normalizedSearchLower}%`
            const searchPredicate = normalizedSearchLower.length >= 2
              ? db`
                (
                  to_tsvector('simple', coalesce(p.content, '')) @@ plainto_tsquery('simple', ${normalizedSearch})
                  OR lower(p.content) LIKE ${containsPattern}
                )
              `
              : db`
                lower(p.content) LIKE ${containsPattern}
              `
            const userFlagJoins = userId ? db`
              LEFT JOIN (
                SELECT DISTINCT post_id FROM likes
                WHERE user_id = ${userId} AND post_id IN (SELECT id FROM search_posts)
              ) my_likes ON my_likes.post_id = sp.id
              LEFT JOIN (
                SELECT DISTINCT post_id FROM reposts
                WHERE user_id = ${userId} AND post_id IN (SELECT id FROM search_posts)
              ) my_reposts ON my_reposts.post_id = sp.id
              LEFT JOIN (
                SELECT DISTINCT post_id FROM bookmarks
                WHERE user_id = ${userId} AND post_id IN (SELECT id FROM search_posts)
              ) my_bookmarks ON my_bookmarks.post_id = sp.id
            ` : db``

            return db`
              WITH search_posts AS (
                SELECT
                  p.id,
                  p.content,
                  p.image_url,
                  p.quoted_post_id,
                  p.is_repost,
                  p.original_post_id,
                  p.created_at,
                  p.likes_count,
                  p.comments_count,
                  p.reposts_count,
                  p.bookmarks_count,
                  u.id as user_id,
                  u.username,
                  u.display_name,
                  u.avatar_url,
                  u.avatar_color,
                  u.avatar_initials,
                  qp.id as quoted_id,
                  qp.content as quoted_content,
                  qp.image_url as quoted_image_url,
                  qu.username as quoted_username,
                  qu.display_name as quoted_display_name,
                  qu.avatar_url as quoted_avatar_url,
                  qu.avatar_color as quoted_avatar_color,
                  qu.avatar_initials as quoted_avatar_initials,
                  ts_rank(
                    to_tsvector('simple', coalesce(p.content, '')),
                    plainto_tsquery('simple', ${normalizedSearch})
                  ) as search_rank,
                  CASE
                    WHEN lower(p.content) LIKE ${containsPattern} THEN 1
                    ELSE 0
                  END as contains_match
                FROM posts p
                JOIN users u ON p.user_id = u.id
                LEFT JOIN posts qp
                  ON qp.id = p.quoted_post_id
                 AND qp.moderation_status = 'visible'
                 AND qp.community_id IS NULL
                 AND EXISTS (
                   SELECT 1
                   FROM users quoted_author
                   WHERE quoted_author.id = qp.user_id
                     AND (
                       COALESCE(quoted_author.is_private, false) = false
                       OR ${userId ? db`qp.user_id = ${userId}` : db`false`}
                       OR ${userId ? db`
                         EXISTS (
                           SELECT 1
                           FROM follows quoted_follow
                           WHERE quoted_follow.follower_id = ${userId}
                             AND quoted_follow.following_id = qp.user_id
                             AND quoted_follow.status = 'accepted'
                         )
                       ` : db`false`}
                     )
                 )
                LEFT JOIN users qu ON qu.id = qp.user_id
                WHERE p.is_repost = false
                  AND p.community_id IS NULL
                  AND p.moderation_status = 'visible'
                  AND (
                    COALESCE(u.is_private, false) = false
                    OR ${userId ? db`p.user_id = ${userId}` : db`false`}
                    OR ${userId ? db`
                      EXISTS (
                        SELECT 1
                        FROM follows vf
                        WHERE vf.follower_id = ${userId}
                          AND vf.following_id = p.user_id
                          AND vf.status = 'accepted'
                      )
                    ` : db`false`}
                  )
                  AND ${searchPredicate}
                ORDER BY search_rank DESC, contains_match DESC, p.created_at DESC, p.id DESC
                LIMIT ${pageSize + 1}
              )
              SELECT sp.*,
                     ${userId ? db`(my_likes.post_id IS NOT NULL)` : db`false`} as liked,
                     ${userId ? db`(my_reposts.post_id IS NOT NULL)` : db`false`} as reposted,
                     ${userId ? db`(my_bookmarks.post_id IS NOT NULL)` : db`false`} as bookmarked
              FROM search_posts sp
              ${userFlagJoins}
              ORDER BY sp.search_rank DESC, sp.contains_match DESC, sp.created_at DESC, sp.id DESC
            `
          })

          const normalized = normalizePostRows((rows as Array<Record<string, unknown>>).slice(0, pageSize))
          const postIds = normalized.map((post) => String(post.id))
          const pollsByPostId = await withIsolatedDbRetry((db) => loadPollsByPostId(db, postIds, userId))
          const mediaByPostId = await withIsolatedDbRetry((db) => loadPostMediaByPostIds(db, postIds))
          const tagsByPostId = await withIsolatedDbRetry((db) => loadTagsByPostIds(db, postIds))

          return {
            posts: attachTagsToPosts(attachPollsToPosts(attachMediaToPosts(normalized, mediaByPostId), pollsByPostId), tagsByPostId),
            nextCursor: null,
          }
        }

        if (profileUserId) {
          const rows = await withDbRetry((db) => {
            const cursorFilter = decodedCollectionCursor ? db`
              AND (
                profile_items.item_created_at < ${decodedCollectionCursor.createdAt}
                OR (profile_items.item_created_at = ${decodedCollectionCursor.createdAt} AND profile_items.item_id < ${decodedCollectionCursor.id})
              )
            ` : db``
            const userFlagJoins = userId ? db`
              LEFT JOIN (
                SELECT DISTINCT post_id FROM likes
                WHERE user_id = ${userId} AND post_id IN (SELECT id FROM feed_posts)
              ) my_likes ON my_likes.post_id = fp.id
              LEFT JOIN (
                SELECT DISTINCT post_id FROM reposts
                WHERE user_id = ${userId} AND post_id IN (SELECT id FROM feed_posts)
              ) my_reposts ON my_reposts.post_id = fp.id
              LEFT JOIN (
                SELECT DISTINCT post_id FROM bookmarks
                WHERE user_id = ${userId} AND post_id IN (SELECT id FROM feed_posts)
              ) my_bookmarks ON my_bookmarks.post_id = fp.id
            ` : db``

            return db`
              WITH profile_items AS (
                SELECT p.id as item_id,
                       p.id as post_id,
                       p.created_at as item_created_at
                FROM posts p
                WHERE p.user_id = ${profileUserId}
                  AND p.is_repost = false
                  AND p.community_id IS NULL
                  AND p.moderation_status = 'visible'
                UNION ALL
                SELECT r.id as item_id,
                       r.post_id,
                       r.created_at as item_created_at
                FROM reposts r
                JOIN posts reposted_post ON reposted_post.id = r.post_id
                JOIN users reposted_author ON reposted_author.id = reposted_post.user_id
                WHERE r.user_id = ${profileUserId}
                  AND reposted_post.is_repost = false
                  AND reposted_post.community_id IS NULL
                  AND reposted_post.moderation_status = 'visible'
                  AND (
                    COALESCE(reposted_author.is_private, false) = false
                    OR ${userId ? db`reposted_post.user_id = ${userId}` : db`false`}
                    OR ${userId ? db`
                      EXISTS (
                        SELECT 1
                        FROM follows reposted_follow
                        WHERE reposted_follow.follower_id = ${userId}
                          AND reposted_follow.following_id = reposted_post.user_id
                          AND reposted_follow.status = 'accepted'
                      )
                    ` : db`false`}
                  )
              ),
              feed_posts AS (
                SELECT profile_items.item_id as cursor_id,
                       p.id, p.content, p.image_url, p.quoted_post_id, p.is_repost, p.original_post_id,
                       profile_items.item_created_at as created_at,
                       p.likes_count, p.comments_count, p.reposts_count, p.bookmarks_count,
                       u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials,
                       qp.id as quoted_id, qp.content as quoted_content, qp.image_url as quoted_image_url,
                       qu.username as quoted_username, qu.display_name as quoted_display_name,
                       qu.avatar_url as quoted_avatar_url, qu.avatar_color as quoted_avatar_color, qu.avatar_initials as quoted_avatar_initials
                FROM profile_items
                JOIN posts p ON p.id = profile_items.post_id
                JOIN users u ON p.user_id = u.id
                LEFT JOIN posts qp
                  ON qp.id = p.quoted_post_id
                 AND qp.moderation_status = 'visible'
                 AND qp.community_id IS NULL
                 AND EXISTS (
                   SELECT 1
                   FROM users quoted_author
                   WHERE quoted_author.id = qp.user_id
                     AND (
                       COALESCE(quoted_author.is_private, false) = false
                       OR ${userId ? db`qp.user_id = ${userId}` : db`false`}
                       OR ${userId ? db`
                         EXISTS (
                           SELECT 1
                           FROM follows quoted_follow
                           WHERE quoted_follow.follower_id = ${userId}
                             AND quoted_follow.following_id = qp.user_id
                             AND quoted_follow.status = 'accepted'
                         )
                       ` : db`false`}
                     )
                 )
                LEFT JOIN users qu ON qu.id = qp.user_id
                WHERE true
                  ${cursorFilter}
                ORDER BY profile_items.item_created_at DESC, profile_items.item_id DESC
                LIMIT ${pageSize + 1}
              )
              SELECT fp.*,
                     ${userId ? db`(my_likes.post_id IS NOT NULL)` : db`false`} as liked,
                     ${userId ? db`(my_reposts.post_id IS NOT NULL)` : db`false`} as reposted,
                     ${userId ? db`(my_bookmarks.post_id IS NOT NULL)` : db`false`} as bookmarked
              FROM feed_posts fp
              ${userFlagJoins}
              ORDER BY fp.created_at DESC, fp.cursor_id DESC
            `
          })

          const visibleRows = (rows as Array<Record<string, unknown>>).slice(0, pageSize)
          const lastRow = visibleRows.at(-1)
          const nextCursor =
            (rows as Array<Record<string, unknown>>).length > pageSize && lastRow
              ? encodeCreatedAtCursor({
                  createdAt: String(lastRow.created_at),
                  id: String(lastRow.cursor_id),
                })
              : null

          const normalized = normalizePostRows(visibleRows)
          const postIds = normalized.map((post) => String(post.id))
          const pollsByPostId = await withIsolatedDbRetry((db) => loadPollsByPostId(db, postIds, userId))
          const mediaByPostId = await withIsolatedDbRetry((db) => loadPostMediaByPostIds(db, postIds))
          const tagsByPostId = await withIsolatedDbRetry((db) => loadTagsByPostIds(db, postIds))

          return {
            posts: attachTagsToPosts(attachPollsToPosts(attachMediaToPosts(normalized, mediaByPostId), pollsByPostId), tagsByPostId),
            nextCursor,
          }
        }

        const rows = await withDbRetry(async (db) => {
          const cursorFilter = decodedCollectionCursor ? db`
            AND (
              p.created_at < ${decodedCollectionCursor.createdAt}
              OR (p.created_at = ${decodedCollectionCursor.createdAt} AND p.id < ${decodedCollectionCursor.id})
            )
          ` : db``
          let whereClause = db``
          if (tag) {
            whereClause = db`
              WHERE p.is_repost = false
                AND p.community_id IS NULL
                AND p.moderation_status = 'visible'
                AND EXISTS (
                  SELECT 1
                  FROM post_tags pt
                  WHERE pt.post_id = p.id
                    AND pt.tag = ${tag}
                )
                ${cursorFilter}
            `
          } else if (tab === 'following' && userId) {
            whereClause = db`
              WHERE (
                p.user_id IN (
                  SELECT following_id
                  FROM follows
                  WHERE follower_id = ${userId}
                    AND status = 'accepted'
                )
                OR p.user_id = ${userId}
              )
                AND p.community_id IS NULL
                AND p.moderation_status = 'visible'
                ${cursorFilter}
            `
          } else if (decodedCollectionCursor) {
            whereClause = db`
              WHERE p.community_id IS NULL
                AND p.moderation_status = 'visible'
                AND (
                p.created_at < ${decodedCollectionCursor.createdAt}
                OR (p.created_at = ${decodedCollectionCursor.createdAt} AND p.id < ${decodedCollectionCursor.id})
              )
            `
          }

          const userFlagJoins = userId ? db`
            LEFT JOIN (
              SELECT DISTINCT post_id FROM likes
              WHERE user_id = ${userId} AND post_id IN (SELECT id FROM feed_posts)
            ) my_likes ON my_likes.post_id = fp.id
            LEFT JOIN (
              SELECT DISTINCT post_id FROM reposts
              WHERE user_id = ${userId} AND post_id IN (SELECT id FROM feed_posts)
            ) my_reposts ON my_reposts.post_id = fp.id
            LEFT JOIN (
              SELECT DISTINCT post_id FROM bookmarks
              WHERE user_id = ${userId} AND post_id IN (SELECT id FROM feed_posts)
            ) my_bookmarks ON my_bookmarks.post_id = fp.id
          ` : db``

          return db`
            WITH feed_posts AS (
              SELECT p.id, p.content, p.image_url, p.quoted_post_id, p.is_repost, p.original_post_id, p.created_at,
                     p.likes_count, p.comments_count, p.reposts_count, p.bookmarks_count,
                     u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials,
                     qp.id as quoted_id, qp.content as quoted_content, qp.image_url as quoted_image_url,
                     qu.username as quoted_username, qu.display_name as quoted_display_name,
                     qu.avatar_url as quoted_avatar_url, qu.avatar_color as quoted_avatar_color, qu.avatar_initials as quoted_avatar_initials
              FROM posts p
              JOIN users u ON p.user_id = u.id
              LEFT JOIN posts qp
                ON qp.id = p.quoted_post_id
               AND qp.moderation_status = 'visible'
               AND qp.community_id IS NULL
               AND EXISTS (
                 SELECT 1
                 FROM users quoted_author
                 WHERE quoted_author.id = qp.user_id
                   AND (
                     COALESCE(quoted_author.is_private, false) = false
                     OR ${userId ? db`qp.user_id = ${userId}` : db`false`}
                     OR ${userId ? db`
                       EXISTS (
                         SELECT 1
                         FROM follows quoted_follow
                         WHERE quoted_follow.follower_id = ${userId}
                           AND quoted_follow.following_id = qp.user_id
                           AND quoted_follow.status = 'accepted'
                       )
                     ` : db`false`}
                   )
               )
              LEFT JOIN users qu ON qu.id = qp.user_id
              ${whereClause}
              ${(profileUserId || (tab === 'following' && userId))
                ? db``
                : db`
                  AND (
                    COALESCE(u.is_private, false) = false
                    OR ${userId ? db`p.user_id = ${userId}` : db`false`}
                    OR ${userId ? db`
                      EXISTS (
                        SELECT 1
                        FROM follows vf
                        WHERE vf.follower_id = ${userId}
                          AND vf.following_id = p.user_id
                          AND vf.status = 'accepted'
                      )
                    ` : db`false`}
                  )
                `}
              ORDER BY p.created_at DESC, p.id DESC
              LIMIT ${pageSize + 1}
            )
            SELECT fp.*,
                   ${userId ? db`(my_likes.post_id IS NOT NULL)` : db`false`} as liked,
                   ${userId ? db`(my_reposts.post_id IS NOT NULL)` : db`false`} as reposted,
                   ${userId ? db`(my_bookmarks.post_id IS NOT NULL)` : db`false`} as bookmarked
            FROM feed_posts fp
            ${userFlagJoins}
            ORDER BY fp.created_at DESC, fp.id DESC
          `
        })

        const visibleRows = (rows as Array<Record<string, unknown>>).slice(0, pageSize)
        const lastRow = visibleRows.at(-1)
        const nextCursor =
          (rows as Array<Record<string, unknown>>).length > pageSize && lastRow
            ? encodeCreatedAtCursor({
                createdAt: String(lastRow.created_at),
                id: String(lastRow.id),
              })
            : null

        const normalized = normalizePostRows(visibleRows)
        const postIds = normalized.map((post) => String(post.id))
        const pollsByPostId = await withIsolatedDbRetry((db) => loadPollsByPostId(db, postIds, userId))
        const mediaByPostId = await withIsolatedDbRetry((db) => loadPostMediaByPostIds(db, postIds))
        const tagsByPostId = await withIsolatedDbRetry((db) => loadTagsByPostIds(db, postIds))

        return {
          posts: attachTagsToPosts(attachPollsToPosts(attachMediaToPosts(normalized, mediaByPostId), pollsByPostId), tagsByPostId),
          nextCursor,
        }
      }

      const shouldCacheFollowing = !tag && !normalizedSearch && !profileUserId && tab === 'following' && Boolean(userId)
      const page = shouldCacheFollowing
        ? await loadThroughCache(
            cacheKeys.feedFollowing({
              userId: userId as string,
              cursor: cursorParam,
              pageSize,
            }),
            getCacheTtls().followingFeedSeconds,
            loadCollectionPage,
            {
              metric: 'feed.following.page',
            },
          )
        : await loadCollectionPage()

      return NextResponse.json(page)
    } catch (error) {
      console.error('Posts fetch error:', error)
      return NextResponse.json({ error: 'Failed to fetch posts' }, { status: 500 })
    }
  })
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const accountRows = await withDbRetry((db) => db`
      SELECT moderation_status
      FROM users
      WHERE id = ${session.userId}
      LIMIT 1
    `)
    if (accountRows[0]?.moderation_status === 'suspended') {
      return NextResponse.json({ error: 'Account is suspended' }, { status: 403 })
    }

    const rateLimit = await enforceRateLimit({
      request,
      userId: session.userId,
      policy: {
        scope: 'post_create',
        ...getRateLimitPolicies().createPost,
      },
    })
    if (rateLimit && !rateLimit.allowed) {
      return createRateLimitResponse(rateLimit, 'Too many post creations')
    }

    const payload = await request.json().catch(() => null)
    const parsed = createPostPayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getPostValidationErrorMessage(parsed.error) }, { status: 400 })
    }
    const { content, imageUrl, media, quotedPostId, communityId, pollOptions, tags } = parsed.data
    const normalizedPollOptions = pollOptions
    const normalizedTags = normalizePostTags(tags)

    if (communityId && quotedPostId) {
      return NextResponse.json({ error: 'Community posts cannot quote repost' }, { status: 400 })
    }

    if (communityId) {
      const communityState = await withDbRetry((db) => loadCommunityViewerState(db, session.userId, communityId))
      if (!communityState) {
        return NextResponse.json({ error: 'Community not found' }, { status: 404 })
      }

      if (!communityState.canWrite) {
        return NextResponse.json({ error: 'Only accepted members can post in this community' }, { status: 403 })
      }
    }

    if (quotedPostId) {
      const quotedPost = await withDbRetry((db) => loadPostAccessContext(db, session.userId, quotedPostId))
      if (!quotedPost || !quotedPost.canRead) {
        return NextResponse.json({ error: 'Quoted post not found' }, { status: 404 })
      }

      if (quotedPost.isCommunityPost) {
        return NextResponse.json({ error: 'Community posts cannot be quoted' }, { status: 400 })
      }
    }

    const rows = await withDbRetry((db) => db`
        WITH inserted_post AS (
          INSERT INTO posts (user_id, content, image_url, quoted_post_id, community_id)
          VALUES (${session.userId}, ${content || ''}, ${imageUrl || null}, ${quotedPostId || null}, ${communityId || null})
          RETURNING id, user_id, content, image_url, quoted_post_id, is_repost, original_post_id, community_id, created_at
        )
        SELECT ip.id, ip.content, ip.image_url, ip.quoted_post_id, ip.is_repost, ip.original_post_id, ip.community_id, ip.created_at,
               c.name as community_name, c.visibility as community_visibility,
               u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials
        FROM inserted_post ip
        JOIN users u ON u.id = ip.user_id
        LEFT JOIN communities c ON c.id = ip.community_id
      `)

    const insertedPost = rows[0] as Record<string, unknown>
    let poll: Record<string, unknown> | null = null

    if (normalizedPollOptions.length >= 2) {
      try {
        const pollRows = await withDbRetry((db) => db`
          INSERT INTO post_polls (post_id)
          VALUES (${insertedPost.id as string})
          RETURNING id
        `)
        const pollId = pollRows[0].id as string

        for (const [index, option] of normalizedPollOptions.entries()) {
          await withDbRetry((db) => db`
            INSERT INTO post_poll_options (poll_id, label, position)
            VALUES (${pollId}, ${option}, ${index})
          `)
        }

        poll = {
          id: pollId,
          total_votes: 0,
          user_vote_option_id: null,
          options: normalizedPollOptions.map((option, index) => ({
            id: `temp-${index}`,
            label: option,
            position: index,
            votes_count: 0,
            percentage: 0,
          })),
        }
      } catch (error) {
        await withDbRetry((db) => db`
          DELETE FROM posts
          WHERE id = ${insertedPost.id as string}
        `).catch(() => {})
        throw error
      }
    }

    if (media.length > 0) {
      try {
        const mediaInsertResult = await withDbRetry((db) =>
          insertPostMediaByPostId(db, insertedPost.id as string, media)
        )

        if (!mediaInsertResult.ok) {
          const canFallbackToLegacySingleImage =
            media.length === 1 &&
            media[0]?.type === 'image' &&
            Boolean(imageUrl)

          if (!canFallbackToLegacySingleImage) {
            await withDbRetry((db) => db`
              DELETE FROM posts
              WHERE id = ${insertedPost.id as string}
            `).catch(() => {})

            return NextResponse.json(
              { error: 'Media storage is not ready yet. Please try again shortly.' },
              { status: 503 },
            )
          }
        }
      } catch (error) {
        await withDbRetry((db) => db`
          DELETE FROM posts
          WHERE id = ${insertedPost.id as string}
        `).catch(() => {})
        throw error
      }
    }

    if (content.length > 0) {
      await withDbRetry((db) =>
        createMentionNotifications(db, {
          actorUserId: session.userId,
          content,
          postId: insertedPost.id as string,
        })
      )
    }

    if (normalizedTags.length > 0) {
      await withDbRetry((db) => insertPostTags(db, insertedPost.id as string, normalizedTags))
    }

    if (communityId) {
      await withDbRetry((db) => db`
        UPDATE communities
        SET posts_count = GREATEST(COALESCE(posts_count, 0) + 1, 0),
            updated_at = NOW()
        WHERE id = ${communityId}
      `)
    } else {
      after(async () => {
        try {
          await invalidateFeedCachesForUserAndFollowers(session.userId)
          await invalidateGuestForYouFeedCaches()
          await invalidateUserProfileCaches({ userIds: [session.userId] })
        } catch (cacheError) {
          console.error('Post create cache invalidation error:', cacheError)
        }

        try {
          await refreshForYouCandidateSetForUserAndFollowers(session.userId)
          await refreshForYouCandidateSets([null])
        } catch (feedRefreshError) {
          console.error('Post create feed refresh error:', feedRefreshError)
        }
      })
    }

    return NextResponse.json({
      post: {
        ...insertedPost,
        tags: normalizedTags.map((tag) => `#${tag}`),
        likes_count: 0,
        comments_count: 0,
        reposts_count: 0,
        bookmarks_count: 0,
        media,
        liked: false,
        reposted: false,
        bookmarked: false,
        community: insertedPost.community_id && insertedPost.community_name && insertedPost.community_visibility
          ? {
              id: String(insertedPost.community_id),
              name: String(insertedPost.community_name),
              visibility: String(insertedPost.community_visibility) as 'public' | 'restricted' | 'private',
            }
          : null,
        quoted_post: null,
        poll,
      }
    }, { status: 201 })
  } catch (error) {
    console.error('Post create error:', error)
    return NextResponse.json({ error: 'Failed to create post' }, { status: 500 })
  }
}
