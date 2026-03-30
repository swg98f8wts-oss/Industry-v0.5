import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { loadCachedPublicProfileByUsername, loadFollowStatus } from "@/lib/server/profile"

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ username: string }> },
) {
  try {
    const session = await getSession()
    const { username } = await params

    const profile = await loadCachedPublicProfileByUsername(username)
    if (!profile) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    const followStatus = session ? await loadFollowStatus(session.userId, profile.id) : "none"
    return NextResponse.json({
      user: {
        ...profile,
        is_following: followStatus === "accepted",
        follow_status: followStatus,
      },
    })
  } catch (error) {
    console.error("User by username fetch error:", error)
    return NextResponse.json({ error: "Failed to fetch user" }, { status: 500 })
  }
}
