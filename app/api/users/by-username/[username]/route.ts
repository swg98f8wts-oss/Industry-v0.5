import { NextRequest, NextResponse } from "next/server"
import { withDbRetry } from "@/lib/db"
import { getSession } from "@/lib/auth"
import { toBool, toInt } from "@/lib/normalize"

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ username: string }> },
) {
  try {
    const session = await getSession()
    const { username } = await params

    const rows = await withDbRetry((db) => db`
      SELECT u.id, u.username, u.display_name, u.bio, u.location,
             u.avatar_url, u.avatar_color, u.avatar_initials, u.banner_url, u.created_at,
             (SELECT COUNT(*) FROM follows WHERE follower_id = u.id) as following_count,
             (SELECT COUNT(*) FROM follows WHERE following_id = u.id) as followers_count,
             (SELECT COUNT(*) FROM posts WHERE user_id = u.id AND is_repost = false) as posts_count,
             ${session ? db`(SELECT COUNT(*) FROM follows WHERE follower_id = ${session.userId} AND following_id = u.id) > 0` : db`false`} as is_following
      FROM users u
      WHERE lower(u.username) = lower(${username})
      LIMIT 1
    `)

    if (rows.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    const user = rows[0]
    return NextResponse.json({
      user: {
        ...user,
        following_count: toInt(user.following_count),
        followers_count: toInt(user.followers_count),
        posts_count: toInt(user.posts_count),
        is_following: toBool(user.is_following),
      },
    })
  } catch (error) {
    console.error("User by username fetch error:", error)
    return NextResponse.json({ error: "Failed to fetch user" }, { status: 500 })
  }
}
