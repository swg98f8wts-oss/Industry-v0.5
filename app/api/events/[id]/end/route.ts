import { NextRequest, NextResponse } from 'next/server'

import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { isUuid } from '@/lib/events/types'
import { assertHost, loadEventForMutation } from '@/lib/events/live'
import { getRealtimeProvider } from '@/lib/realtime/provider'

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
    const hostResult = assertHost(event, session.userId)
    if (!hostResult.ok) {
      return NextResponse.json({ error: hostResult.error }, { status: hostResult.status })
    }

    await withDbRetry((db) => db`
      UPDATE events
      SET status = 'ended',
          ended_at = NOW()
      WHERE id = ${eventId}
        AND host_id = ${session.userId}
        AND status = 'live'
    `)

    await getRealtimeProvider().endRoom({
      eventId,
      providerRoomId: event.provider_room_id,
    }).catch((providerError) => {
      console.warn('Realtime end room failed:', providerError)
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Event end error:', error)
    return NextResponse.json({ error: 'Failed to end event' }, { status: 500 })
  }
}
