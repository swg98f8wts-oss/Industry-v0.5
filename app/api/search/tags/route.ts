import { NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { toInt } from '@/lib/normalize'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const query = (searchParams.get('q') || '').trim().toLowerCase()

    if (!query) {
      return NextResponse.json({ tags: [] })
    }

    const rows = await withDbRetry((db) => db.unsafe(
      `
        SELECT pt.tag as tag, COUNT(*)::int as count
        FROM post_tags pt
        JOIN posts p ON p.id = pt.post_id
        WHERE p.is_repost = false
          AND pt.tag LIKE $1
        GROUP BY pt.tag
        ORDER BY count DESC, tag ASC
        LIMIT 20
      `,
      [`${query}%`],
    ))

    return NextResponse.json({
      tags: rows.map((row) => ({
        tag: `#${String(row.tag)}`,
        count: toInt(row.count),
      })),
    })
  } catch (error) {
    console.error('Tag search error:', error)
    return NextResponse.json({ error: 'Failed to search tags' }, { status: 500 })
  }
}
