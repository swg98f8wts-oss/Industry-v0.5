import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { toInt } from '@/lib/normalize'
import { getCacheTtls } from '@/lib/server/cache/config'
import { cacheKeys } from '@/lib/server/cache/keys'
import { loadThroughCache } from '@/lib/server/cache/service'
import { observeRoute } from '@/lib/server/observability/request'
import { normalizeSearchQueryLower } from '@/lib/server/search'
import { normalizeTag } from '@/lib/tags'

export async function GET(request: NextRequest) {
  return observeRoute('api.search.tags', async () => {
    try {
      const { searchParams } = new URL(request.url)
      const query = normalizeTag(normalizeSearchQueryLower(searchParams.get('q')))

      if (!query) {
        return NextResponse.json({ tags: [] })
      }

      if (query.length > 64) {
        return NextResponse.json({ error: 'Search query is too long' }, { status: 400 })
      }

      const response = await loadThroughCache(
        cacheKeys.searchTags(query),
        getCacheTtls().searchTagsSeconds,
        async () => {
          const rows = await withDbRetry((db) => db`
            SELECT pt.tag as tag, COUNT(*)::int as count
            FROM post_tags pt
            JOIN posts p ON p.id = pt.post_id
            WHERE pt.tag LIKE ${`${query}%`}
              AND p.community_id IS NULL
              AND p.moderation_status = 'visible'
            GROUP BY pt.tag
            ORDER BY count DESC, tag ASC
            LIMIT 20
          `)

          return {
            tags: rows.map((row) => ({
              tag: `#${String(row.tag)}`,
              count: toInt(row.count),
            })),
          }
        },
        {
          metric: 'search.tags',
        },
      )

      return NextResponse.json(response)
    } catch (error) {
      console.error('Tag search error:', error)
      return NextResponse.json({ error: 'Failed to search tags' }, { status: 500 })
    }
  })
}
