import { NextRequest, NextResponse } from "next/server"

import { getSession } from "@/lib/auth"
import { normalizeSearchQuery, normalizeSearchQueryLower } from "@/lib/server/search"
import { decodeCreatedAtCursor, encodeCreatedAtCursor } from "@/lib/server/pagination"
import { observeRoute } from "@/lib/server/observability/request"
import { withDbRetry } from "@/lib/db"
import {
  type CommunityAccessRow,
  mapCommunitySummaryRow,
} from "@/lib/server/communities/service"
import {
  createCommunityPayloadSchema,
  getCommunityValidationErrorMessage,
} from "@/lib/server/validation/communities"

const DEFAULT_PAGE_SIZE = 20
const MAX_PAGE_SIZE = 40

export async function GET(request: NextRequest) {
  return observeRoute("api.communities", async () => {
    try {
      const session = await getSession()
      const viewerUserId = session?.userId ?? null
      const { searchParams } = new URL(request.url)
      const scope = searchParams.get("scope") === "mine" ? "mine" : "discover"
      const normalizedSearch = normalizeSearchQuery(searchParams.get("search"))
      const normalizedSearchLower = normalizeSearchQueryLower(searchParams.get("search"))
      const cursorParam = searchParams.get("cursor")
      const decodedCursor = decodeCreatedAtCursor(cursorParam)
      const requestedLimit = Number(searchParams.get("limit") ?? "")
      const pageSize =
        Number.isFinite(requestedLimit) && requestedLimit > 0
          ? Math.min(Math.floor(requestedLimit), MAX_PAGE_SIZE)
          : DEFAULT_PAGE_SIZE

      if (scope === "mine" && !viewerUserId) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      }

      if (normalizedSearch.length > 120) {
        return NextResponse.json({ error: "Search query is too long" }, { status: 400 })
      }

      if (cursorParam && !decodedCursor) {
        return NextResponse.json({ error: "Invalid cursor" }, { status: 400 })
      }

      const rows = await withDbRetry((db) => {
        const cursorFilter = decodedCursor ? db`
          AND (
            c.created_at < ${decodedCursor.createdAt}
            OR (c.created_at = ${decodedCursor.createdAt} AND c.id < ${decodedCursor.id})
          )
        ` : db``
        const searchFilter = normalizedSearchLower
          ? db`
            AND (
              lower(c.name) LIKE ${`%${normalizedSearchLower}%`}
              OR lower(c.description) LIKE ${`%${normalizedSearchLower}%`}
            )
          `
          : db``

        if (scope === "mine" && viewerUserId) {
          return db<CommunityAccessRow[]>`
            WITH community_rows AS (
              SELECT c.id,
                     c.name,
                     c.description,
                     to_jsonb(c)->>'banner_url' as banner_url,
                     c.visibility,
                     c.owner_user_id,
                     owner.username as owner_username,
                     owner.display_name as owner_display_name,
                     c.members_count,
                     c.posts_count,
                     c.created_at,
                     c.updated_at,
                     cm.status as membership_status,
                     cm.role as membership_role
              FROM community_memberships cm
              JOIN communities c ON c.id = cm.community_id
              JOIN users owner ON owner.id = c.owner_user_id
              WHERE cm.user_id = ${viewerUserId}
                AND cm.status = 'accepted'
                ${cursorFilter}
                ${searchFilter}
              ORDER BY c.created_at DESC, c.id DESC
              LIMIT ${pageSize + 1}
            )
            SELECT *
            FROM community_rows
            ORDER BY created_at DESC, id DESC
          `
        }

        return db<CommunityAccessRow[]>`
          WITH community_rows AS (
            SELECT c.id,
                   c.name,
                   c.description,
                   to_jsonb(c)->>'banner_url' as banner_url,
                   c.visibility,
                   c.owner_user_id,
                   owner.username as owner_username,
                   owner.display_name as owner_display_name,
                   c.members_count,
                   c.posts_count,
                   c.created_at,
                   c.updated_at,
                   ${viewerUserId ? db`cm.status` : db`NULL::text`} as membership_status,
                   ${viewerUserId ? db`cm.role` : db`NULL::text`} as membership_role
            FROM communities c
            JOIN users owner ON owner.id = c.owner_user_id
            ${viewerUserId
              ? db`
                LEFT JOIN community_memberships cm
                  ON cm.community_id = c.id
                 AND cm.user_id = ${viewerUserId}
              `
              : db``}
            WHERE true
              ${cursorFilter}
              ${searchFilter}
            ORDER BY c.created_at DESC, c.id DESC
            LIMIT ${pageSize + 1}
          )
          SELECT *
          FROM community_rows
          ORDER BY created_at DESC, id DESC
        `
      })

      const visibleRows = rows.slice(0, pageSize)
      const lastRow = visibleRows.at(-1)
      const nextCursor =
        rows.length > pageSize && lastRow
          ? encodeCreatedAtCursor({
              createdAt: String(lastRow.created_at),
              id: String(lastRow.id),
            })
          : null

      return NextResponse.json({
        communities: visibleRows.map((row) => mapCommunitySummaryRow(row, viewerUserId)),
        nextCursor,
      })
    } catch (error) {
      console.error("Communities fetch error:", error)
      return NextResponse.json({ error: "Failed to load communities" }, { status: 500 })
    }
  })
}

export async function POST(request: NextRequest) {
  return observeRoute("api.communities.create", async () => {
    try {
      const session = await getSession()
      if (!session?.userId) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      }

      const payload = await request.json().catch(() => null)
      const parsed = createCommunityPayloadSchema.safeParse(payload)
      if (!parsed.success) {
        return NextResponse.json({ error: getCommunityValidationErrorMessage(parsed.error) }, { status: 400 })
      }

      const { name, description, visibility } = parsed.data
      const hasBannerUrl = Object.prototype.hasOwnProperty.call(parsed.data, "bannerUrl")
      const nextBannerUrl = parsed.data.bannerUrl ?? null
      const rows = await withDbRetry((db) => db<CommunityAccessRow[]>`
        WITH inserted_community AS (
          INSERT INTO communities (
            name,
            description,
            visibility,
            owner_user_id,
            ${hasBannerUrl ? db`banner_url,` : db``}
            members_count,
            posts_count,
            created_at,
            updated_at
          )
          VALUES (
            ${name},
            ${description},
            ${visibility},
            ${session.userId},
            ${hasBannerUrl ? db`${nextBannerUrl},` : db``}
            1,
            0,
            NOW(),
            NOW()
          )
          RETURNING *
        ),
        inserted_membership AS (
          INSERT INTO community_memberships (
            community_id,
            user_id,
            status,
            role,
            created_at,
            updated_at
          )
          SELECT id, ${session.userId}, 'accepted', 'owner', NOW(), NOW()
          FROM inserted_community
        )
        SELECT c.id,
               c.name,
               c.description,
               to_jsonb(c)->>'banner_url' as banner_url,
               c.visibility,
               c.owner_user_id,
               owner.username as owner_username,
               owner.display_name as owner_display_name,
               c.members_count,
               c.posts_count,
               c.created_at,
               c.updated_at,
               'accepted'::text as membership_status,
               'owner'::text as membership_role
        FROM inserted_community c
        JOIN users owner ON owner.id = c.owner_user_id
      `)

      return NextResponse.json({
        community: mapCommunitySummaryRow(rows[0], session.userId),
      }, { status: 201 })
    } catch (error) {
      if (
        error
        && typeof error === "object"
        && "code" in error
        && error.code === "42703"
        && "message" in error
        && typeof error.message === "string"
        && error.message.includes("banner_url")
      ) {
        return NextResponse.json(
          { error: "Community banners are temporarily unavailable until the remote schema is updated" },
          { status: 409 },
        )
      }

      console.error("Community create error:", error)
      return NextResponse.json({ error: "Failed to create community" }, { status: 500 })
    }
  })
}
