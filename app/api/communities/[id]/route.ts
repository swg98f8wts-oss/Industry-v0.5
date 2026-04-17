import { NextRequest, NextResponse } from "next/server"

import { getSession } from "@/lib/auth"
import { withDbRetry } from "@/lib/db"
import {
  type CommunityAccessRow,
  mapCommunitySummaryRow,
} from "@/lib/server/communities/service"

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
