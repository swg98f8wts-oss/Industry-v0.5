import { NextRequest, NextResponse } from 'next/server'

import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { isUuid } from '@/lib/events/types'
import { assertLiveEvent, loadEventForMutation } from '@/lib/events/live'
import { getRealtimeProvider } from '@/lib/realtime/provider'

function getMutedState(payload: { muted?: unknown; enabled?: unknown; mic_status?: unknown; micStatus?: unknown } | null) {
  if (typeof payload?.muted === 'boolean') {
    return payload.muted
  }

  if (typeof payload?.enabled === 'boolean') {
    return !payload.enabled
  }

  const micStatus = payload?.mic_status ?? payload?.micStatus
  if (micStatus === 'muted') {
    return true
  }

  if (micStatus === 'unmuted') {
    return false
  }

  return true
}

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
    const payload = await request.json().catch(() => null) as {
      targetUserId?: unknown
      muted?: unknown
      enabled?: unknown
      mic_status?: unknown
      micStatus?: unknown
    } | null
    const targetUserId = payload?.targetUserId ?? session.userId
    const muted = getMutedState(payload)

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

    const currentRole = event.host_id === session.userId ? 'host' : event.current_role
    if (!muted && (
      targetUserId !== session.userId
      || event.current_left_at
      || (currentRole !== 'host' && currentRole !== 'speaker')
    )) {
      return NextResponse.json({ error: 'Only participants can unmute themselves' }, { status: 403 })
    }

    const nextMicStatus = muted ? 'muted' : 'unmuted'
    const rows = await withDbRetry((db) => db<{ id: string }[]>`
      UPDATE event_participants
      SET mic_status = ${nextMicStatus}
      WHERE event_id = ${eventId}
        AND user_id = ${targetUserId}
        AND left_at IS NULL
      RETURNING id
    `)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Participant not found' }, { status: 404 })
    }

    if (muted) {
      await getRealtimeProvider().muteParticipant({
        eventId,
        providerRoomId: event.provider_room_id,
        userId: targetUserId,
      }).catch((providerError) => {
        console.warn('Realtime mute failed:', providerError)
      })
    }

    return NextResponse.json({ mic_status: nextMicStatus })
  } catch (error) {
    console.error('Event mute error:', error)
    return NextResponse.json({ error: 'Failed to mute participant' }, { status: 500 })
  }
}
