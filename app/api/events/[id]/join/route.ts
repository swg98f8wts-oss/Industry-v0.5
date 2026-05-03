import { NextRequest, NextResponse } from 'next/server'

import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { consumeEventInviteToken } from '@/lib/events/invites'
import { isUuid } from '@/lib/events/types'
import {
  assertLiveEvent,
  calculateParticipantPermissions,
  loadAccessibleEventForMutation,
  type JoinEventRow,
} from '@/lib/events/live'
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
    if (!isUuid(eventId)) {
      return NextResponse.json({ error: 'Invalid event id' }, { status: 400 })
    }

    const inviteToken = request.nextUrl.searchParams.get('inviteToken') ?? request.nextUrl.searchParams.get('token')
    const event = await withDbRetry(async (db) => {
      const accessibleEvent = await loadAccessibleEventForMutation(db, eventId, session.userId)

      if (accessibleEvent) {
        return accessibleEvent
      }

      return consumeEventInviteToken(db, eventId, session.userId, inviteToken)
    })
    if (!event) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 })
    }

    const liveResult = assertLiveEvent(event)
    if (!liveResult.ok) {
      return NextResponse.json({ error: liveResult.error }, { status: liveResult.status })
    }

    const rows = await withDbRetry((db) => db<JoinEventRow[]>`
      WITH upserted_participant AS (
        INSERT INTO event_participants (
          event_id,
          user_id,
          role,
          mic_status,
          camera_status,
          hand_raised,
          joined_at,
          left_at
        )
        VALUES (
          ${eventId},
          ${session.userId},
          ${event.host_id === session.userId ? 'host' : 'listener'},
          'muted',
          'off',
          false,
          NOW(),
          NULL
        )
        ON CONFLICT (event_id, user_id) DO UPDATE
        SET left_at = NULL,
            hand_raised = false,
            joined_at = CASE
              WHEN event_participants.left_at IS NULL THEN event_participants.joined_at
              ELSE NOW()
            END,
            role = CASE
              WHEN event_participants.user_id = ${event.host_id} THEN 'host'
              ELSE event_participants.role
            END
        RETURNING *
      )
      SELECT e.id,
             e.title,
             e.provider_room_id,
             e.event_type,
             e.status,
             up.role,
             u.display_name,
             u.username
      FROM events e
      JOIN upserted_participant up ON up.event_id = e.id
      JOIN users u ON u.id = up.user_id
      WHERE e.id = ${eventId}
      LIMIT 1
    `)

    const joined = rows[0]
    if (!joined) {
      return NextResponse.json({ error: 'Could not join event' }, { status: 500 })
    }

    const permissions = calculateParticipantPermissions(joined.event_type, joined.role)
    const token = await getRealtimeProvider().createJoinToken({
      eventId: joined.id,
      providerRoomId: joined.provider_room_id ?? joined.id,
      userId: session.userId,
      displayName: joined.display_name || joined.username,
      role: joined.role,
      eventType: joined.event_type,
      permissions,
    })

    if (token.roomId && token.roomId !== joined.provider_room_id) {
      await withDbRetry((db) => db`
        UPDATE events
        SET provider_room_id = ${token.roomId}
        WHERE id = ${joined.id}
      `)
    }

    return NextResponse.json({ token, role: joined.role, permissions })
  } catch (error) {
    console.error('Event join error:', error)
    return NextResponse.json({ error: 'Failed to join event' }, { status: 500 })
  }
}
