import { NextRequest, NextResponse } from 'next/server'

import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { isCameraStatus, isUuid, type CameraStatus } from '@/lib/events/types'
import { assertLiveEvent, loadEventForMutation } from '@/lib/events/live'

function getNextCameraStatus(payload: unknown): CameraStatus | null {
  if (!payload || typeof payload !== 'object') {
    return null
  }

  const data = payload as Record<string, unknown>
  if (typeof data.enabled === 'boolean') {
    return data.enabled ? 'on' : 'off'
  }

  const cameraStatus = data.camera_status ?? data.cameraStatus
  return isCameraStatus(cameraStatus) ? cameraStatus : null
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
    const nextCameraStatus = getNextCameraStatus(await request.json().catch(() => null))

    if (!isUuid(eventId)) {
      return NextResponse.json({ error: 'Invalid event id' }, { status: 400 })
    }

    if (!nextCameraStatus) {
      return NextResponse.json({ error: 'Invalid camera status' }, { status: 400 })
    }

    const event = await withDbRetry((db) => loadEventForMutation(db, eventId, session.userId))
    const liveResult = assertLiveEvent(event)
    if (!liveResult.ok) {
      return NextResponse.json({ error: liveResult.error }, { status: liveResult.status })
    }

    if (event.event_type !== 'video') {
      return NextResponse.json({ error: 'Camera is not available for audio events' }, { status: 400 })
    }

    const currentRole = event.host_id === session.userId ? 'host' : event.current_role
    if (event.current_left_at || (currentRole !== 'host' && currentRole !== 'speaker')) {
      return NextResponse.json({ error: 'Only active speakers can use video' }, { status: 403 })
    }

    await withDbRetry((db) => db`
      UPDATE event_participants
      SET camera_status = ${nextCameraStatus}
      WHERE event_id = ${eventId}
        AND user_id = ${session.userId}
        AND left_at IS NULL
    `)

    return NextResponse.json({ camera_status: nextCameraStatus })
  } catch (error) {
    console.error('Event camera error:', error)
    return NextResponse.json({ error: 'Failed to update camera' }, { status: 500 })
  }
}
