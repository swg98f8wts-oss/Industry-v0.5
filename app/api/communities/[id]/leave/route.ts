import { NextRequest, NextResponse } from "next/server"

import { getSession } from "@/lib/auth"
import { withDbRetry } from "@/lib/db"
import { loadCommunityViewerState } from "@/lib/server/communities/service"

export async function POST(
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

    if (communityState.isOwner) {
      return NextResponse.json({ error: "Community owner cannot leave" }, { status: 400 })
    }

    if (communityState.membershipStatus === "none") {
      return NextResponse.json({ success: true, membership_status: "none" })
    }

    await withDbRetry((db) => db`
      WITH deleted_membership AS (
        DELETE FROM community_memberships
        WHERE community_id = ${communityId}
          AND user_id = ${session.userId}
        RETURNING status
      )
      UPDATE communities
      SET members_count = GREATEST(
            COALESCE(members_count, 0)
            - CASE
                WHEN EXISTS (
                  SELECT 1 FROM deleted_membership
                  WHERE status = 'accepted'
                ) THEN 1
                ELSE 0
              END,
            0
          ),
          updated_at = NOW()
      WHERE id = ${communityId}
    `)

    return NextResponse.json({ success: true, membership_status: "none" })
  } catch (error) {
    console.error("Community leave error:", error)
    return NextResponse.json({ error: "Failed to leave community" }, { status: 500 })
  }
}
