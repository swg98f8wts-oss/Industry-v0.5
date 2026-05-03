import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { recordPostEvent } from '@/lib/events/server'
import { isPostEventType, isUuid } from '@/lib/events/types'
import { loadPostAccessContext } from '@/lib/server/communities/service'

export async function POST(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const payload = await request.json().catch(() => null) as {
      postId?: unknown
      eventType?: unknown
      value?: unknown
    } | null

    const postId = payload?.postId
    const eventType = payload?.eventType
    const value = payload?.value

    if (!isUuid(postId)) {
      return NextResponse.json({ error: 'Invalid postId' }, { status: 400 })
    }

    if (!isPostEventType(eventType)) {
      return NextResponse.json({ error: 'Invalid eventType' }, { status: 400 })
    }

    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value))) {
      return NextResponse.json({ error: 'Invalid value' }, { status: 400 })
    }

    const accessContext = await withDbRetry((db) => loadPostAccessContext(db, session.userId, postId))
    if (!accessContext?.canRead) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    }

    const result = await withDbRetry((db) => recordPostEvent(db, {
      userId: session.userId,
      postId,
      eventType,
      value,
    }))

    if (!result.postExists) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    }

    return NextResponse.json({
      ok: true,
      inserted: result.inserted,
      deduped: result.deduped,
    })
  } catch (error) {
    console.error('Post events error:', error)
    return NextResponse.json({ error: 'Failed to record event' }, { status: 500 })
  }
}
