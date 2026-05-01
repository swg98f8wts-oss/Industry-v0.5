import { NextRequest, NextResponse } from 'next/server'

import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { isUuid } from '@/lib/events/types'
import { loadEventForMutation, loadEventRoom } from '@/lib/events/live'
import { getRealtimeProvider } from '@/lib/realtime/provider'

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

export async function DELETE(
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

    if (event.host_id !== session.userId) {
      return NextResponse.json({ error: 'Only the host can delete this event' }, { status: 403 })
    }

    await getRealtimeProvider().endRoom({
      eventId,
      providerRoomId: event.provider_room_id,
    }).catch((providerError) => {
      console.warn('Realtime delete room failed:', providerError)
    })

    await withDbRetry((db) => db`
      DELETE FROM events
      WHERE id = ${eventId}
        AND host_id = ${session.userId}
    `)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Event delete error:', error)
    return NextResponse.json({ error: 'Failed to delete event' }, { status: 500 })
  }
}
