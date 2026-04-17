import { NextRequest, NextResponse } from "next/server"

import { getSession } from "@/lib/auth"
import { withDbRetry } from "@/lib/db"
import { loadCommunityViewerState } from "@/lib/server/communities/service"
import {
  getCommunityValidationErrorMessage,
  resolveCommunityRequestPayloadSchema,
} from "@/lib/server/validation/communities"

export async function GET(
  _request: NextRequest,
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

    const communityState = await withDbRetry((db) => loadCommunityViewerState(db, session.userId, communityId))
    if (!communityState) {
      return NextResponse.json({ error: "Community not found" }, { status: 404 })
    }

    if (!communityState.canManageRequests) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const rows = await withDbRetry((db) => db`
      SELECT cm.created_at,
             u.id,
             u.username,
             u.display_name,
             u.avatar_url,
             u.avatar_color,
             u.avatar_initials,
             u.bio,
             u.location,
             u.created_at as user_created_at
      FROM community_memberships cm
      JOIN users u ON u.id = cm.user_id
      WHERE cm.community_id = ${communityId}
        AND cm.status = 'pending'
      ORDER BY cm.created_at ASC, u.id ASC
    `)

    return NextResponse.json({
      requests: rows.map((row) => ({
        created_at: String(row.created_at),
        user: {
          id: String(row.id),
          username: String(row.username),
          display_name: String(row.display_name),
          avatar_url: (row.avatar_url as string | null) ?? null,
          avatar_color: String(row.avatar_color ?? ""),
          avatar_initials: String(row.avatar_initials ?? ""),
          bio: String(row.bio ?? ""),
          location: String(row.location ?? ""),
          created_at: String(row.user_created_at),
        },
      })),
    })
  } catch (error) {
    console.error("Community requests fetch error:", error)
    return NextResponse.json({ error: "Failed to load community requests" }, { status: 500 })
  }
}

export async function POST(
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
    const parsed = resolveCommunityRequestPayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getCommunityValidationErrorMessage(parsed.error) }, { status: 400 })
    }

    const communityState = await withDbRetry((db) => loadCommunityViewerState(db, session.userId, communityId))
    if (!communityState) {
      return NextResponse.json({ error: "Community not found" }, { status: 404 })
    }

    if (!communityState.canManageRequests) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const { userId, action } = parsed.data

    if (action === "approve") {
      const rows = await withDbRetry((db) => db`
        WITH updated_request AS (
          UPDATE community_memberships
          SET status = 'accepted',
              updated_at = NOW()
          WHERE community_id = ${communityId}
            AND user_id = ${userId}
            AND status = 'pending'
          RETURNING 1
        )
        UPDATE communities
        SET members_count = GREATEST(
              COALESCE(members_count, 0) + (SELECT COUNT(*) FROM updated_request),
              0
            ),
            updated_at = NOW()
        WHERE id = ${communityId}
        RETURNING (SELECT COUNT(*) FROM updated_request)::int as affected
      `)

      if (!rows[0] || Number(rows[0].affected ?? 0) === 0) {
        return NextResponse.json({ error: "Request not found" }, { status: 404 })
      }

      return NextResponse.json({ success: true, membership_status: "accepted" })
    }

    const rows = await withDbRetry((db) => db`
      WITH deleted_request AS (
        DELETE FROM community_memberships
        WHERE community_id = ${communityId}
          AND user_id = ${userId}
          AND status = 'pending'
        RETURNING 1
      )
      UPDATE communities
      SET updated_at = NOW()
      WHERE id = ${communityId}
      RETURNING (SELECT COUNT(*) FROM deleted_request)::int as affected
    `)

    if (!rows[0] || Number(rows[0].affected ?? 0) === 0) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 })
    }

    return NextResponse.json({ success: true, membership_status: "none" })
  } catch (error) {
    console.error("Community request resolve error:", error)
    return NextResponse.json({ error: "Failed to resolve community request" }, { status: 500 })
  }
}
