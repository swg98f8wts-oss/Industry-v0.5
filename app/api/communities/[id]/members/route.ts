import { NextRequest, NextResponse } from "next/server"

import { getSession } from "@/lib/auth"
import { withDbRetry } from "@/lib/db"
import {
  canManageCommunityRoles,
} from "@/lib/server/communities/policy"
import { loadCommunityViewerState } from "@/lib/server/communities/service"
import {
  getCommunityValidationErrorMessage,
  updateCommunityMemberRolePayloadSchema,
} from "@/lib/server/validation/communities"

type CommunityMemberRow = {
  created_at: string
  role: "owner" | "moderator" | "member"
  id: string
  username: string
  display_name: string
  avatar_url: string | null
  avatar_color: string | null
  avatar_initials: string | null
  bio: string | null
  location: string | null
  user_created_at: string
}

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

    const rows = await withDbRetry((db) => db<CommunityMemberRow[]>`
      SELECT cm.created_at,
             cm.role,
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
        AND cm.status = 'accepted'
      ORDER BY cm.created_at ASC, u.id ASC
      LIMIT 100
    `)

    return NextResponse.json({
      members: rows.map((row) => ({
        joined_at: String(row.created_at),
        role: row.role,
        user: {
          id: String(row.id),
          username: String(row.username),
          display_name: String(row.display_name),
          avatar_url: row.avatar_url ?? null,
          avatar_color: String(row.avatar_color ?? ""),
          avatar_initials: String(row.avatar_initials ?? ""),
          bio: String(row.bio ?? ""),
          location: String(row.location ?? ""),
          created_at: String(row.user_created_at),
        },
      })),
    })
  } catch (error) {
    console.error("Community members fetch error:", error)
    return NextResponse.json({ error: "Failed to load community members" }, { status: 500 })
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
    const parsed = updateCommunityMemberRolePayloadSchema.safeParse(payload)
    if (!parsed.success) {
      return NextResponse.json({ error: getCommunityValidationErrorMessage(parsed.error) }, { status: 400 })
    }

    const communityState = await withDbRetry((db) => loadCommunityViewerState(db, session.userId, communityId))
    if (!communityState) {
      return NextResponse.json({ error: "Community not found" }, { status: 404 })
    }

    if (!canManageCommunityRoles({ role: communityState.role, isOwner: communityState.isOwner })) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const { userId, role } = parsed.data
    if (userId === communityState.ownerUserId) {
      return NextResponse.json({ error: "Community owner role cannot be changed" }, { status: 400 })
    }

    const rows = await withDbRetry((db) => db<{ role: "moderator" | "member" }[]>`
      UPDATE community_memberships
      SET role = ${role},
          updated_at = NOW()
      WHERE community_id = ${communityId}
        AND user_id = ${userId}
        AND status = 'accepted'
        AND role <> 'owner'
      RETURNING role
    `)

    if (!rows[0]) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      role: rows[0].role,
    })
  } catch (error) {
    console.error("Community member role update error:", error)
    return NextResponse.json({ error: "Failed to update community member role" }, { status: 500 })
  }
}
