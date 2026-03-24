import { NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { toInt } from '@/lib/normalize'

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
    WITH tagged_posts AS (
      SELECT DISTINCT pt.tag, pt.post_id
      FROM post_tags pt
      JOIN posts p ON p.id = pt.post_id
      WHERE p.is_repost = false
        ${lookbackFilter}
        ${excludeFilter}
    ),
    like_counts AS (
      SELECT l.post_id, COUNT(*)::int as likes_count
      FROM likes l
      WHERE l.post_id IN (SELECT post_id FROM tagged_posts)
      GROUP BY l.post_id
    ),
    comment_counts AS (
      SELECT c.post_id, COUNT(*)::int as comments_count
      FROM comments c
      WHERE c.post_id IN (SELECT post_id FROM tagged_posts)
      GROUP BY c.post_id
    ),
    repost_counts AS (
      SELECT r.post_id, COUNT(*)::int as reposts_count
      FROM reposts r
      WHERE r.post_id IN (SELECT post_id FROM tagged_posts)
      GROUP BY r.post_id
    ),
    bookmark_counts AS (
      SELECT b.post_id, COUNT(*)::int as bookmarks_count
      FROM bookmarks b
      WHERE b.post_id IN (SELECT post_id FROM tagged_posts)
      GROUP BY b.post_id
    )
    SELECT tp.tag,
           COUNT(*)::int as posts_count,
           (
             COUNT(*) * 3
             + COALESCE(SUM(lc.likes_count), 0) * 1.2
             + COALESCE(SUM(cc.comments_count), 0) * 4
             + COALESCE(SUM(rc.reposts_count), 0) * 3
             + COALESCE(SUM(bc.bookmarks_count), 0) * 4.5
           )::float8 as trend_score
    FROM tagged_posts tp
    LEFT JOIN like_counts lc ON lc.post_id = tp.post_id
    LEFT JOIN comment_counts cc ON cc.post_id = tp.post_id
    LEFT JOIN repost_counts rc ON rc.post_id = tp.post_id
    LEFT JOIN bookmark_counts bc ON bc.post_id = tp.post_id
    GROUP BY tp.tag
    ORDER BY trend_score DESC, posts_count DESC, tp.tag ASC
    LIMIT ${limit}
  `
}

export async function GET() {
  try {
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

    return NextResponse.json({
      tags: rows.map((row) => ({
        tag: `#${String(row.tag)}`,
        count: toInt(row.posts_count),
      })),
    })
  } catch (error) {
    console.error('Trending tags error:', error)
    return NextResponse.json({ error: 'Failed to load trending tags' }, { status: 500 })
  }
}
