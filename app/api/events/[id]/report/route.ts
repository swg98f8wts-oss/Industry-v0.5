import { NextRequest, NextResponse } from 'next/server'

import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { isUuid } from '@/lib/events/types'
import { loadAccessibleEventForMutation, normalizeReportPayload } from '@/lib/events/live'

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

    const parsed = normalizeReportPayload(await request.json().catch(() => null))
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 })
    }

    const event = await withDbRetry((db) => loadAccessibleEventForMutation(db, eventId, session.userId))
    if (!event) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 })
    }

    if (parsed.targetUserId) {
      const participantRows = await withDbRetry((db) => db<{ id: string }[]>`
        SELECT id
        FROM event_participants
        WHERE event_id = ${eventId}
          AND user_id = ${parsed.targetUserId}
        LIMIT 1
      `)

      if (participantRows.length === 0) {
        return NextResponse.json({ error: 'Participant not found' }, { status: 404 })
      }
    }

    await withDbRetry((db) => db`
      INSERT INTO event_reports (
        event_id,
        reporter_id,
        target_user_id,
        reason
      )
      VALUES (
        ${eventId},
        ${session.userId},
        ${parsed.targetUserId},
        ${parsed.reason}
      )
    `)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Event report error:', error)
    return NextResponse.json({ error: 'Failed to report event' }, { status: 500 })
  }
}
