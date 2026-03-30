import { NextRequest, NextResponse } from "next/server"

import { getSession } from "@/lib/auth"
import { withDbRetry } from "@/lib/db"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    const { id: userId } = await params
    const type = request.nextUrl.searchParams.get("type")

    if (type !== "followers" && type !== "following") {
      return NextResponse.json({ error: "Invalid connection type" }, { status: 400 })
    }

    const rows = await withDbRetry((db) => {
      const viewerJoin = session
        ? db`
          LEFT JOIN follows viewer_follows
            ON viewer_follows.follower_id = ${session.userId}
           AND viewer_follows.following_id = u.id
           AND viewer_follows.status = 'accepted'
        `
        : db``

      const isFollowingSelect = session
        ? db`(viewer_follows.following_id IS NOT NULL)`
        : db`false`

      if (type === "following") {
        return db`
          SELECT
            u.id,
            u.username,
            u.display_name,
            u.avatar_url,
            u.avatar_color,
            u.avatar_initials,
            ${isFollowingSelect} as is_following
          FROM follows f
          JOIN users u ON u.id = f.following_id
          ${viewerJoin}
          WHERE f.follower_id = ${userId}
            AND f.status = 'accepted'
          ORDER BY f.created_at DESC, u.id DESC
          LIMIT 100
        `
      }

      return db`
        SELECT
          u.id,
          u.username,
          u.display_name,
          u.avatar_url,
          u.avatar_color,
          u.avatar_initials,
          ${isFollowingSelect} as is_following
        FROM follows f
        JOIN users u ON u.id = f.follower_id
        ${viewerJoin}
        WHERE f.following_id = ${userId}
          AND f.status = 'accepted'
        ORDER BY f.created_at DESC, u.id DESC
        LIMIT 100
      `
    })

    return NextResponse.json({
      users: rows.map((row) => ({
        id: String(row.id),
        username: String(row.username),
        display_name: String(row.display_name),
        avatar_url: row.avatar_url ? String(row.avatar_url) : null,
        avatar_color: String(row.avatar_color),
        avatar_initials: String(row.avatar_initials),
        is_following: Boolean(row.is_following),
      })),
    })
  } catch (error) {
    console.error("Connections fetch error:", error)
    return NextResponse.json({ error: "Failed to fetch connections" }, { status: 500 })
  }
}
