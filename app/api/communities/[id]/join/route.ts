import { NextRequest, NextResponse } from "next/server"

import { getSession } from "@/lib/auth"
import { withDbRetry } from "@/lib/db"
import { resolveJoinStatusForVisibility } from "@/lib/server/communities/policy"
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

    if (communityState.isOwner || communityState.membershipStatus === "accepted") {
      return NextResponse.json({ membership_status: "accepted" })
    }

    const desiredStatus = resolveJoinStatusForVisibility(communityState.visibility)

    if (desiredStatus === "accepted") {
      await withDbRetry((db) => db`
        WITH previous_membership AS (
          SELECT status
          FROM community_memberships
          WHERE community_id = ${communityId}
            AND user_id = ${session.userId}
          LIMIT 1
        ),
        upsert_membership AS (
          INSERT INTO community_memberships (
            community_id,
            user_id,
            status,
            role,
            created_at,
            updated_at
          )
          VALUES (
            ${communityId},
            ${session.userId},
            'accepted',
            'member',
            NOW(),
            NOW()
          )
          ON CONFLICT (community_id, user_id)
          DO UPDATE SET
            status = 'accepted',
            updated_at = NOW()
        )
        UPDATE communities
        SET members_count = GREATEST(
              COALESCE(members_count, 0)
              + CASE
                  WHEN EXISTS (
                    SELECT 1 FROM previous_membership
                    WHERE status = 'accepted'
                  ) THEN 0
                  ELSE 1
                END,
              0
            ),
            updated_at = NOW()
        WHERE id = ${communityId}
      `)

      return NextResponse.json({ membership_status: "accepted" })
    }

    await withDbRetry((db) => db`
      INSERT INTO community_memberships (
        community_id,
        user_id,
        status,
        role,
        created_at,
        updated_at
      )
      VALUES (
        ${communityId},
        ${session.userId},
        'pending',
        'member',
        NOW(),
        NOW()
      )
      ON CONFLICT (community_id, user_id)
      DO UPDATE SET
        status = CASE
          WHEN community_memberships.status = 'accepted' THEN 'accepted'
          ELSE 'pending'
        END,
        updated_at = NOW()
    `)

    return NextResponse.json({ membership_status: "pending" })
  } catch (error) {
    console.error("Community join error:", error)
    return NextResponse.json({ error: "Failed to join community" }, { status: 500 })
  }
}
