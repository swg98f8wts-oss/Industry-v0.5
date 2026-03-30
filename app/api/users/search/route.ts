import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { toBool } from '@/lib/normalize'
import { getRateLimitPolicies } from '@/lib/server/cache/config'
import { observeRoute } from '@/lib/server/observability/request'
import { createRateLimitResponse, enforceRateLimit } from '@/lib/server/rate-limit'
import { normalizeSearchQueryLower } from '@/lib/server/search'

export async function GET(request: NextRequest) {
  return observeRoute('api.users.search', async () => {
    try {
      const session = await getSession()
      if (!session?.userId) {
        return NextResponse.json({ users: [] })
      }

      const { searchParams } = new URL(request.url)
      const query = normalizeSearchQueryLower(searchParams.get('q'))
      const full = searchParams.get('full') === '1'
      const limit = full ? 20 : 6
      const candidateLimit = full ? 48 : 16
      const prefixPattern = `${query}%`
      const containsPattern = `%${query}%`

      if (!query) {
        return NextResponse.json({ users: [] })
      }

      if (query.length > 64) {
        return NextResponse.json({ error: 'Search query is too long' }, { status: 400 })
      }

      const rateLimit = await enforceRateLimit({
        request,
        userId: session.userId,
        policy: {
          scope: 'user_search',
          ...getRateLimitPolicies().userSearch,
        },
      })
      if (rateLimit && !rateLimit.allowed) {
        return createRateLimitResponse(rateLimit, 'Too many search requests')
      }

      const rows = await withDbRetry((db) => db`
        WITH candidate_users AS (
          SELECT
            u.id,
            u.username,
            u.display_name,
            u.avatar_url,
            u.avatar_color,
            u.avatar_initials,
            u.is_private,
            CASE
              WHEN lower(u.username) = ${query} THEN 4
              WHEN lower(u.username) LIKE ${prefixPattern} THEN 3
              WHEN lower(u.display_name) LIKE ${prefixPattern} THEN 2
              WHEN lower(u.username) LIKE ${containsPattern} THEN 1
              ELSE 0
            END as match_score
          FROM users u
          WHERE
            lower(u.username) LIKE ${prefixPattern}
            OR lower(u.display_name) LIKE ${prefixPattern}
            ${query.length >= 3
              ? db`
                OR lower(u.username) LIKE ${containsPattern}
                OR lower(u.display_name) LIKE ${containsPattern}
              `
              : db``}
          ORDER BY match_score DESC, lower(u.username) ASC
          LIMIT ${candidateLimit}
        )
        SELECT
          cu.id,
          cu.username,
          cu.display_name,
          cu.avatar_url,
          cu.avatar_color,
          cu.avatar_initials,
          cu.is_private,
          ${full ? db`COALESCE(f.status, 'none')` : db`'none'`} as follow_status,
          ${full ? db`(f.status = 'accepted')` : db`false`} as is_following
        FROM candidate_users cu
        ${full
          ? db`
            LEFT JOIN follows f
              ON f.follower_id = ${session.userId}
             AND f.following_id = cu.id
          `
          : db``}
        ORDER BY cu.match_score DESC, lower(cu.username) ASC
        LIMIT ${limit}
      `)

      return NextResponse.json({
        users: rows.map((row) => ({
          ...row,
          is_private: toBool(row.is_private),
          follow_status: String(row.follow_status ?? 'none'),
          is_following: toBool(row.is_following),
        })),
      })
    } catch (error) {
      console.error('User search error:', error)
      return NextResponse.json({ error: 'Failed to search users' }, { status: 500 })
    }
  })
}
