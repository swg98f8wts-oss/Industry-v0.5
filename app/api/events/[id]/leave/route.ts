import { NextRequest, NextResponse } from 'next/server'

import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { isUuid } from '@/lib/events/types'
import { loadEventForMutation } from '@/lib/events/live'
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
    if (!event) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 })
    }

    await withDbRetry((db) => db`
      UPDATE event_participants
      SET left_at = NOW(),
          mic_status = 'muted',
          camera_status = 'off',
          hand_raised = false
      WHERE event_id = ${eventId}
        AND user_id = ${session.userId}
    `)

    await getRealtimeProvider().removeParticipant({
      eventId,
      providerRoomId: event.provider_room_id,
      userId: session.userId,
    }).catch((providerError) => {
      console.warn('Realtime leave participant removal failed:', providerError)
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Event leave error:', error)
    return NextResponse.json({ error: 'Failed to leave event' }, { status: 500 })
  }
}
