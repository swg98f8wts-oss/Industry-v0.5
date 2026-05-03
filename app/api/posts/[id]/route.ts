import { after, NextRequest, NextResponse } from 'next/server'
import { withDbRetry, withIsolatedDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import {
  invalidateFeedCachesForUserAndFollowers,
  invalidateGuestForYouFeedCaches,
  invalidateUserProfileCaches,
} from '@/lib/server/cache/invalidation'
import {
  refreshForYouCandidateSetForUserAndFollowers,
  refreshForYouCandidateSets,
} from '@/lib/server/feed/for-you-pipeline'
import { normalizePostRow } from '@/lib/post-row'
import {
  attachMediaToPosts,
  isMissingPostMediaTableError,
  loadPostMediaByPostIds,
} from '@/lib/post-media-store'
import { attachPollsToPosts, loadPollsByPostId } from '@/lib/post-polls'
import { attachTagsToPosts, loadTagsByPostIds } from '@/lib/post-tags'
import { isUuid } from '@/lib/events/types'
import { loadPostAccessContext } from '@/lib/server/communities/service'
import { enqueueBackgroundJob } from '@/lib/server/jobs/queue'
import { processImmediateBackgroundJobsSafely } from '@/lib/server/jobs/processor'

type UrlRow = {
  url: string | null
}

function getUniqueUrls(urls: Array<string | null | undefined>) {
  return [...new Set(urls.map((url) => url?.trim()).filter((url): url is string => Boolean(url)))]
}

async function findReferencedStorageUrls(postId: string, urls: string[]) {
  if (urls.length === 0) {
    return new Set<string>()
  }

  const [postRows, userRows, communityRows] = await Promise.all([
    withDbRetry((db) => db<UrlRow[]>`
      SELECT DISTINCT image_url AS url
      FROM posts
      WHERE id <> ${postId}
        AND image_url IN ${db(urls)}
    `),
    withDbRetry((db) => db<UrlRow[]>`
      SELECT DISTINCT url
      FROM (
        SELECT avatar_url AS url
        FROM users
        WHERE avatar_url IN ${db(urls)}
        UNION
        SELECT banner_url AS url
        FROM users
        WHERE banner_url IN ${db(urls)}
      ) storage_refs
    `),
    withDbRetry((db) => db<UrlRow[]>`
      SELECT DISTINCT banner_url AS url
      FROM communities
      WHERE banner_url IN ${db(urls)}
    `),
  ])

  let postMediaRows: UrlRow[] = []

  try {
    postMediaRows = await withDbRetry((db) => db<UrlRow[]>`
      SELECT DISTINCT url
      FROM post_media
      WHERE post_id <> ${postId}
        AND url IN ${db(urls)}
    `)
  } catch (error) {
    if (!isMissingPostMediaTableError(error)) {
      throw error
    }
  }

  return new Set(getUniqueUrls([
    ...postRows.map((row) => row.url),
    ...userRows.map((row) => row.url),
    ...communityRows.map((row) => row.url),
    ...postMediaRows.map((row) => row.url),
  ]))
}

async function getPostById(postId: string, userId: string | null) {
  const rows = await withDbRetry((db) => {
    const userFlagJoins = userId ? db`
      LEFT JOIN likes my_likes
        ON my_likes.post_id = tp.id AND my_likes.user_id = ${userId}
      LEFT JOIN reposts my_reposts
        ON my_reposts.post_id = tp.id AND my_reposts.user_id = ${userId}
      LEFT JOIN bookmarks my_bookmarks
        ON my_bookmarks.post_id = tp.id AND my_bookmarks.user_id = ${userId}
    ` : db``

    return db`
      WITH target_post AS (
        SELECT p.id, p.content, p.image_url, p.quoted_post_id, p.is_repost, p.original_post_id, p.community_id, p.created_at,
               p.likes_count, p.comments_count, p.reposts_count, p.bookmarks_count,
               c.name as community_name, c.visibility as community_visibility,
               u.id as user_id, u.username, u.display_name, u.avatar_url, u.avatar_color, u.avatar_initials,
               qp.id as quoted_id, qp.content as quoted_content, qp.image_url as quoted_image_url,
               qu.username as quoted_username, qu.display_name as quoted_display_name,
               qu.avatar_url as quoted_avatar_url, qu.avatar_color as quoted_avatar_color, qu.avatar_initials as quoted_avatar_initials
        FROM posts p
        JOIN users u ON u.id = p.user_id
        LEFT JOIN communities c ON c.id = p.community_id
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
        WHERE p.id = ${postId}
          AND p.moderation_status = 'visible'
        LIMIT 1
      )
      SELECT tp.*,
             ${userId ? db`(my_likes.post_id IS NOT NULL)` : db`false`} as liked,
             ${userId ? db`(my_reposts.post_id IS NOT NULL)` : db`false`} as reposted,
             ${userId ? db`(my_bookmarks.post_id IS NOT NULL)` : db`false`} as bookmarked
      FROM target_post tp
      ${userFlagJoins}
      LIMIT 1
    `
  })

  if (rows.length === 0) return null
  return normalizePostRow(rows[0] as Record<string, unknown>)
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    const { id: postId } = await params
    if (!isUuid(postId)) {
      return NextResponse.json({ error: 'Invalid post id' }, { status: 400 })
    }

    const post = await getPostById(postId, session?.userId || null)
    if (!post) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    }

    const accessContext = await withDbRetry((db) => loadPostAccessContext(db, session?.userId || null, postId))
    if (!accessContext?.canRead) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    }

    const pollsByPostId = await withIsolatedDbRetry((db) => loadPollsByPostId(db, [postId], session?.userId || null))
    const mediaByPostId = await withIsolatedDbRetry((db) => loadPostMediaByPostIds(db, [postId]))
    const tagsByPostId = await withIsolatedDbRetry((db) => loadTagsByPostIds(db, [postId]))

    return NextResponse.json({ post: attachTagsToPosts(attachPollsToPosts(attachMediaToPosts([post], mediaByPostId), pollsByPostId), tagsByPostId)[0] })
  } catch (error) {
    console.error('Post fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch post' }, { status: 500 })
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id: postId } = await params
    if (!isUuid(postId)) {
      return NextResponse.json({ error: 'Invalid post id' }, { status: 400 })
    }

    const rows = await withDbRetry((db) => db`
      SELECT user_id, image_url, community_id
      FROM posts
      WHERE id = ${postId}
    `)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    }

    const accessContext = await withDbRetry((db) => loadPostAccessContext(db, session.userId, postId))
    const isAuthor = rows[0].user_id === session.userId
    const canModerateCommunityPost = Boolean(accessContext?.isCommunityPost && accessContext?.canManagePosts)

    if (!isAuthor && !canModerateCommunityPost) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const mediaByPostId = await withIsolatedDbRetry((db) => loadPostMediaByPostIds(db, [postId]))
    const candidateStorageUrls = getUniqueUrls([
      rows[0].image_url as string | null,
      ...(mediaByPostId.get(postId) ?? []).map((item) => item.url),
    ])
    const referencedStorageUrls = await findReferencedStorageUrls(postId, candidateStorageUrls)
    const urlsToDelete = candidateStorageUrls.filter((url) => !referencedStorageUrls.has(url))

    await withDbRetry((db) => db`
      DELETE FROM posts WHERE id = ${postId}
    `)

    if (rows[0].community_id) {
      await withDbRetry((db) => db`
        UPDATE communities
        SET posts_count = GREATEST(COALESCE(posts_count, 0) - 1, 0),
            updated_at = NOW()
        WHERE id = ${rows[0].community_id as string}
      `)
    }

    if (urlsToDelete.length > 0) {
      try {
        await enqueueBackgroundJob('storage_delete_public_files', {
          urls: urlsToDelete,
        })
      } catch (jobError) {
        console.error('Post delete storage cleanup job enqueue error:', jobError)
      }
    }

    after(async () => {
      await processImmediateBackgroundJobsSafely()

      if (rows[0].community_id) {
        return
      }

      try {
        await invalidateFeedCachesForUserAndFollowers(session.userId)
        await invalidateGuestForYouFeedCaches()
        await invalidateUserProfileCaches({ userIds: [session.userId] })
      } catch (cacheError) {
        console.error('Delete post cache invalidation error:', cacheError)
      }

      try {
        await refreshForYouCandidateSetForUserAndFollowers(session.userId)
        await refreshForYouCandidateSets([null])
      } catch (feedRefreshError) {
        console.error('Delete post feed refresh error:', feedRefreshError)
      }
    })

    return NextResponse.json({ success: true, cleanedUpMedia: urlsToDelete.length })
  } catch (error) {
    console.error('Delete post error:', error)
    return NextResponse.json({ error: 'Failed to delete post' }, { status: 500 })
  }
}
