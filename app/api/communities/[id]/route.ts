import { NextRequest, NextResponse } from "next/server"

import { getSession } from "@/lib/auth"
import { withDbRetry } from "@/lib/db"
import {
  type CommunityAccessRow,
  mapCommunitySummaryRow,
} from "@/lib/server/communities/service"
import {
  getCommunityValidationErrorMessage,
  updateCommunityPayloadSchema,
} from "@/lib/server/validation/communities"

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    const viewerUserId = session?.userId ?? null
    const { id: communityId } = await params

    if (!communityId) {
      return NextResponse.json({ error: "Community id is required" }, { status: 400 })
    }

    const rows = await withDbRetry((db) => db<CommunityAccessRow[]>`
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
      WHERE c.id = ${communityId}
      LIMIT 1
    `)

    const row = rows[0]
    if (!row) {
      return NextResponse.json({ error: "Community not found" }, { status: 404 })
    }

    return NextResponse.json({
      community: mapCommunitySummaryRow(row, viewerUserId),
    })
  } catch (error) {
    console.error("Community detail error:", error)
    return NextResponse.json({ error: "Failed to load community" }, { status: 500 })
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { id: communityId } = await params
    if (!communityId) {
      return NextResponse.json({ error: "Community id is required" }, { status: 400 })
    }

    const payload = await request.json().catch(() => null)
    const parsed = updateCommunityPayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getCommunityValidationErrorMessage(parsed.error) }, { status: 400 })
    }

    const hasBannerUrl = Object.prototype.hasOwnProperty.call(parsed.data, "bannerUrl")
    const nextBannerUrl = parsed.data.bannerUrl ?? null

    const rows = await withDbRetry((db) => db<CommunityAccessRow[]>`
      WITH updated_community AS (
        UPDATE communities c
        SET ${hasBannerUrl ? db`banner_url = ${nextBannerUrl},` : db``}
            updated_at = NOW()
        WHERE c.id = ${communityId}
          AND c.owner_user_id = ${session.userId}
        RETURNING c.*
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
      FROM updated_community c
      JOIN users owner ON owner.id = c.owner_user_id
    `)

    const row = rows[0]
    if (!row) {
      const existingCommunity = await withDbRetry((db) => db<{ owner_user_id: string }[]>`
        SELECT owner_user_id
        FROM communities
        WHERE id = ${communityId}
        LIMIT 1
      `)

      if (existingCommunity.length === 0) {
        return NextResponse.json({ error: "Community not found" }, { status: 404 })
      }

      return NextResponse.json({ error: "Only the owner can update this community" }, { status: 403 })
    }

    return NextResponse.json({
      community: mapCommunitySummaryRow(row, session.userId),
    })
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

    console.error("Community update error:", error)
    return NextResponse.json({ error: "Failed to update community" }, { status: 500 })
  }
}
