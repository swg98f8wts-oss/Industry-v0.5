import { NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { toInt } from '@/lib/normalize'
import { getCacheTtls } from '@/lib/server/cache/config'
import { cacheKeys } from '@/lib/server/cache/keys'
import { loadThroughCache } from '@/lib/server/cache/service'
import { observeRoute } from '@/lib/server/observability/request'

type TrendingTagRow = {
  tag: string
  posts_count: number | string
  trend_score: number | string
}

async function loadTrendingTags(
  db: Parameters<Parameters<typeof withDbRetry>[0]>[0],
  {
    limit,
    lookbackDays,
    excludeTags = [],
  }: {
    limit: number
    lookbackDays: number | null
    excludeTags?: string[]
  },
) {
  const lookbackFilter = lookbackDays === null
    ? db``
    : db`AND p.created_at >= NOW() - make_interval(days => ${lookbackDays})`
  const excludeFilter = excludeTags.length > 0
    ? db`AND pt.tag NOT IN ${db(excludeTags)}`
    : db``

  return db<TrendingTagRow[]>`
    SELECT pt.tag,
           COUNT(*)::int as posts_count,
           (
             COUNT(*) * 3
             + COALESCE(SUM(p.likes_count), 0) * 1.2
             + COALESCE(SUM(p.comments_count), 0) * 4
             + COALESCE(SUM(p.reposts_count), 0) * 3
             + COALESCE(SUM(p.bookmarks_count), 0) * 4.5
           )::float8 as trend_score
    FROM post_tags pt
    JOIN posts p ON p.id = pt.post_id
    WHERE p.is_repost = false
      AND p.community_id IS NULL
      ${lookbackFilter}
      ${excludeFilter}
    GROUP BY pt.tag
    ORDER BY trend_score DESC, posts_count DESC, pt.tag ASC
    LIMIT ${limit}
  `
}

export async function GET() {
  return observeRoute('api.search.trending', async () => {
    try {
      const response = await loadThroughCache(
        cacheKeys.searchTrending(),
        getCacheTtls().searchTrendingSeconds,
        async () => {
          const limit = 8
          const rows = await withDbRetry(async (db) => {
            const recent = await loadTrendingTags(db, {
              limit,
              lookbackDays: 14,
            })

            if (recent.length >= limit) {
              return recent
            }

            const fallback = await loadTrendingTags(db, {
              limit: limit - recent.length,
              lookbackDays: null,
              excludeTags: recent.map((row) => row.tag),
            })

            return [...recent, ...fallback]
          })

          return {
            tags: rows.map((row) => ({
              tag: `#${String(row.tag)}`,
              count: toInt(row.posts_count),
            })),
          }
        },
        {
          metric: 'search.trending',
        },
      )

      return NextResponse.json(response)
    } catch (error) {
      console.error('Trending tags error:', error)
      return NextResponse.json({ error: 'Failed to load trending tags' }, { status: 500 })
    }
  })
}
