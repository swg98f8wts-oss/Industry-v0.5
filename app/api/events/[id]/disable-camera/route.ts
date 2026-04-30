import { NextRequest, NextResponse } from 'next/server'

import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { isUuid } from '@/lib/events/types'
import { assertHost, loadEventForMutation } from '@/lib/events/live'
import { getRealtimeProvider } from '@/lib/realtime/provider'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id: eventId } = await params
    const payload = await request.json().catch(() => null) as { targetUserId?: unknown } | null
    const targetUserId = payload?.targetUserId

    if (!isUuid(eventId)) {
      return NextResponse.json({ error: 'Invalid event id' }, { status: 400 })
    }

    if (!isUuid(targetUserId)) {
      return NextResponse.json({ error: 'Invalid target user id' }, { status: 400 })
    }

    const event = await withDbRetry((db) => loadEventForMutation(db, eventId, session.userId))
    const hostResult = assertHost(event, session.userId)
    if (!hostResult.ok) {
      return NextResponse.json({ error: hostResult.error }, { status: hostResult.status })
    }

    if (event.event_type !== 'video') {
      return NextResponse.json({ error: 'Camera is not available for audio events' }, { status: 400 })
    }

    const rows = await withDbRetry((db) => db<{ id: string }[]>`
      UPDATE event_participants
      SET camera_status = 'off'
      WHERE event_id = ${eventId}
        AND user_id = ${targetUserId}
        AND left_at IS NULL
      RETURNING id
    `)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Participant not found' }, { status: 404 })
    }

    await getRealtimeProvider().disableParticipantVideo({
      eventId,
      providerRoomId: event.provider_room_id,
      userId: targetUserId,
    }).catch((providerError) => {
      console.warn('Realtime disable video failed:', providerError)
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Event disable camera error:', error)
    return NextResponse.json({ error: 'Failed to disable camera' }, { status: 500 })
  }
}
