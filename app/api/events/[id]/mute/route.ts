import { NextRequest, NextResponse } from 'next/server'

import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { isUuid } from '@/lib/events/types'
import { assertLiveEvent, loadEventForMutation } from '@/lib/events/live'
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
    const targetUserId = payload?.targetUserId ?? session.userId

    if (!isUuid(eventId)) {
      return NextResponse.json({ error: 'Invalid event id' }, { status: 400 })
    }

    if (!isUuid(targetUserId)) {
      return NextResponse.json({ error: 'Invalid target user id' }, { status: 400 })
    }

    const event = await withDbRetry((db) => loadEventForMutation(db, eventId, session.userId))
    const liveResult = assertLiveEvent(event)
    if (!liveResult.ok) {
      return NextResponse.json({ error: liveResult.error }, { status: liveResult.status })
    }

    if (targetUserId !== session.userId && event.host_id !== session.userId) {
      return NextResponse.json({ error: 'Only the host or participant can mute this user' }, { status: 403 })
    }

    const rows = await withDbRetry((db) => db<{ id: string }[]>`
      UPDATE event_participants
      SET mic_status = 'muted'
      WHERE event_id = ${eventId}
        AND user_id = ${targetUserId}
        AND left_at IS NULL
      RETURNING id
    `)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Participant not found' }, { status: 404 })
    }

    await getRealtimeProvider().muteParticipant({
      eventId,
      providerRoomId: event.provider_room_id,
      userId: targetUserId,
    }).catch((providerError) => {
      console.warn('Realtime mute failed:', providerError)
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Event mute error:', error)
    return NextResponse.json({ error: 'Failed to mute participant' }, { status: 500 })
  }
}
