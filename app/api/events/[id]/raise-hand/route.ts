import { NextRequest, NextResponse } from 'next/server'

import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { isUuid } from '@/lib/events/types'
import { assertLiveEvent, loadEventForMutation } from '@/lib/events/live'
import { toBool } from '@/lib/normalize'

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id: eventId } = await params
    if (!isUuid(eventId)) {
      return NextResponse.json({ error: 'Invalid event id' }, { status: 400 })
    }

    const event = await withDbRetry((db) => loadEventForMutation(db, eventId, session.userId))
    const liveResult = assertLiveEvent(event)
    if (!liveResult.ok) {
      return NextResponse.json({ error: liveResult.error }, { status: liveResult.status })
    }

    if (event.current_left_at || event.current_role !== 'listener') {
      return NextResponse.json({ error: 'Only active listeners can raise a hand' }, { status: 403 })
    }

    const rows = await withDbRetry((db) => db<{ hand_raised: boolean | string }[]>`
      UPDATE event_participants
      SET hand_raised = NOT hand_raised
      WHERE event_id = ${eventId}
        AND user_id = ${session.userId}
        AND role = 'listener'
        AND left_at IS NULL
      RETURNING hand_raised
    `)

    return NextResponse.json({ hand_raised: toBool(rows[0]?.hand_raised) })
  } catch (error) {
    console.error('Event raise hand error:', error)
    return NextResponse.json({ error: 'Failed to update hand state' }, { status: 500 })
  }
}
