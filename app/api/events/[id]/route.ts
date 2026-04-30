import { NextRequest, NextResponse } from 'next/server'

import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { isUuid } from '@/lib/events/types'
import { loadEventRoom } from '@/lib/events/live'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    const { id: eventId } = await params

    if (!isUuid(eventId)) {
      return NextResponse.json({ error: 'Invalid event id' }, { status: 400 })
    }

    const room = await withDbRetry((db) => loadEventRoom(db, eventId, session?.userId ?? null))

    if (!room) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 })
    }

    return NextResponse.json({
      ...room,
      currentUserId: session?.userId ?? null,
    })
  } catch (error) {
    console.error('Event detail error:', error)
    return NextResponse.json({ error: 'Failed to load event' }, { status: 500 })
  }
}
