import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { loadCachedPublicProfileByUsername, loadIsFollowing } from "@/lib/server/profile"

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

    const isFollowing = session ? await loadIsFollowing(session.userId, profile.id) : false
    return NextResponse.json({
      user: {
        ...profile,
        is_following: isFollowing,
      },
    })
  } catch (error) {
    console.error("User by username fetch error:", error)
    return NextResponse.json({ error: "Failed to fetch user" }, { status: 500 })
  }
}
