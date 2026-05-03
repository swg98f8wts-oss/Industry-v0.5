import { NextRequest, NextResponse } from "next/server"

import { getSession } from "@/lib/auth"
import { withDbRetry, withIsolatedDbRetry } from "@/lib/db"
import { normalizePostRows } from "@/lib/post-row"
import { attachMediaToPosts, loadPostMediaByPostIds } from "@/lib/post-media-store"
import { attachPollsToPosts, loadPollsByPostId } from "@/lib/post-polls"
import { attachTagsToPosts, loadTagsByPostIds } from "@/lib/post-tags"
import { loadCommunityViewerState } from "@/lib/server/communities/service"
import { decodeCreatedAtCursor, encodeCreatedAtCursor } from "@/lib/server/pagination"

const DEFAULT_PAGE_SIZE = 20
const MAX_PAGE_SIZE = 40

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    const viewerUserId = session?.userId ?? null
    const { id: communityId } = await params
    const { searchParams } = new URL(request.url)
    const cursorParam = searchParams.get("cursor")
    const decodedCursor = decodeCreatedAtCursor(cursorParam)
    const requestedLimit = Number(searchParams.get("limit") ?? "")
    const pageSize =
      Number.isFinite(requestedLimit) && requestedLimit > 0
        ? Math.min(Math.floor(requestedLimit), MAX_PAGE_SIZE)
        : DEFAULT_PAGE_SIZE

    if (!communityId) {
      return NextResponse.json({ error: "Community id is required" }, { status: 400 })
    }

    if (cursorParam && !decodedCursor) {
      return NextResponse.json({ error: "Invalid cursor" }, { status: 400 })
    }

    const communityState = await withDbRetry((db) => loadCommunityViewerState(db, viewerUserId, communityId))
    if (!communityState) {
      return NextResponse.json({ error: "Community not found" }, { status: 404 })
    }

    if (!communityState.canRead) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const rows = await withDbRetry((db) => {
      const cursorFilter = decodedCursor ? db`
        AND (
          p.created_at < ${decodedCursor.createdAt}
          OR (p.created_at = ${decodedCursor.createdAt} AND p.id < ${decodedCursor.id})
        )
      ` : db``

      return db`
        WITH community_posts AS (
          SELECT p.id,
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
                 p.community_id,
                 c.name as community_name,
                 c.visibility as community_visibility,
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
                 qu.avatar_initials as quoted_avatar_initials
          FROM posts p
          JOIN communities c ON c.id = p.community_id
          JOIN users u ON u.id = p.user_id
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
                 OR ${viewerUserId ? db`qp.user_id = ${viewerUserId}` : db`false`}
                 OR ${viewerUserId ? db`
                   EXISTS (
                     SELECT 1
                     FROM follows quoted_follow
                     WHERE quoted_follow.follower_id = ${viewerUserId}
                       AND quoted_follow.following_id = qp.user_id
                       AND quoted_follow.status = 'accepted'
                   )
                 ` : db`false`}
               )
           )
          LEFT JOIN users qu ON qu.id = qp.user_id
          WHERE p.community_id = ${communityId}
            AND p.moderation_status = 'visible'
            ${cursorFilter}
          ORDER BY p.created_at DESC, p.id DESC
          LIMIT ${pageSize + 1}
        )
        SELECT cp.*,
               ${viewerUserId ? db`
                 EXISTS (
                   SELECT 1 FROM likes l
                   WHERE l.user_id = ${viewerUserId}
                     AND l.post_id = cp.id
                 )
               ` : db`false`} as liked,
               ${viewerUserId ? db`
                 EXISTS (
                   SELECT 1 FROM reposts r
                   WHERE r.user_id = ${viewerUserId}
                     AND r.post_id = cp.id
                 )
               ` : db`false`} as reposted,
               ${viewerUserId ? db`
                 EXISTS (
                   SELECT 1 FROM bookmarks b
                   WHERE b.user_id = ${viewerUserId}
                     AND b.post_id = cp.id
                 )
               ` : db`false`} as bookmarked
        FROM community_posts cp
        ORDER BY cp.created_at DESC, cp.id DESC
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
    const postIds = normalized.map((post) => post.id)
    const pollsByPostId = await withIsolatedDbRetry((db) => loadPollsByPostId(db, postIds, viewerUserId))
    const mediaByPostId = await withIsolatedDbRetry((db) => loadPostMediaByPostIds(db, postIds))
    const tagsByPostId = await withIsolatedDbRetry((db) => loadTagsByPostIds(db, postIds))

    return NextResponse.json({
      posts: attachTagsToPosts(attachPollsToPosts(attachMediaToPosts(normalized, mediaByPostId), pollsByPostId), tagsByPostId),
      nextCursor,
    })
  } catch (error) {
    console.error("Community posts error:", error)
    return NextResponse.json({ error: "Failed to load community posts" }, { status: 500 })
  }
}
