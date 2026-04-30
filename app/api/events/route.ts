import crypto from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'

import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { getRealtimeProvider } from '@/lib/realtime/provider'
import {
  isEventType,
  type EventType,
} from '@/lib/events/types'
import {
  loadEventSummaries,
  mapEventSummaryRow,
  normalizeCreateEventPayload,
  type EventSummaryRow,
} from '@/lib/events/live'
import { observeRoute } from '@/lib/server/observability/request'

function normalizeEventTypeFilter(value: string | null): EventType | 'all' | null {
  if (!value || value === 'all') {
    return 'all'
  }

  return isEventType(value) ? value : null
}

export async function GET(request: NextRequest) {
  return observeRoute('api.events', async () => {
    try {
      const session = await getSession()
      const { searchParams } = new URL(request.url)
      const eventType = normalizeEventTypeFilter(searchParams.get('type'))

      if (!eventType) {
        return NextResponse.json({ error: 'Invalid event type' }, { status: 400 })
      }

      const events = await withDbRetry((db) => loadEventSummaries(db, {
        viewerUserId: session?.userId ?? null,
        eventType,
        status: 'live',
      }))

      return NextResponse.json({ events })
    } catch (error) {
      console.error('Events fetch error:', error)
      return NextResponse.json({ error: 'Failed to load events' }, { status: 500 })
    }
  })
}

export async function POST(request: NextRequest) {
  return observeRoute('api.events.create', async () => {
    try {
      const session = await getSession()
      if (!session?.userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }

      const payload = await request.json().catch(() => null)
      const parsed = normalizeCreateEventPayload(payload)
      if (!parsed.ok) {
        return NextResponse.json({ error: parsed.error }, { status: 400 })
      }

      const eventId = crypto.randomUUID()
      const provider = getRealtimeProvider()
      const room = await provider.createRoom({
        eventId,
        eventType: parsed.input.event_type,
        title: parsed.input.title,
      })

      const rows = await withDbRetry((db) => db<EventSummaryRow[]>`
        WITH inserted_event AS (
          INSERT INTO events (
            id,
            title,
            description,
            host_id,
            provider_room_id,
            event_type,
            visibility,
            status,
            created_at,
            started_at
          )
          VALUES (
            ${eventId},
            ${parsed.input.title},
            ${parsed.input.description || null},
            ${session.userId},
            ${room.providerRoomId},
            ${parsed.input.event_type},
            ${parsed.input.visibility},
            'live',
            NOW(),
            NOW()
          )
          RETURNING *
        ),
        inserted_participant AS (
          INSERT INTO event_participants (
            event_id,
            user_id,
            role,
            mic_status,
            camera_status,
            hand_raised,
            joined_at
          )
          SELECT id, host_id, 'host', 'muted', 'off', false, NOW()
          FROM inserted_event
          RETURNING id
        )
        SELECT e.id,
               e.title,
               e.description,
               e.host_id,
               e.post_id,
               e.provider_room_id,
               e.event_type,
               e.status,
               e.visibility,
               e.created_at,
               e.started_at,
               e.ended_at,
               host.username as host_username,
               host.display_name as host_display_name,
               host.avatar_url as host_avatar_url,
               host.avatar_color as host_avatar_color,
               host.avatar_initials as host_avatar_initials,
               COUNT(ep.id) FILTER (WHERE ep.role IN ('host', 'speaker') AND ep.left_at IS NULL) as speakers_count,
               COUNT(ep.id) FILTER (WHERE ep.role = 'listener' AND ep.left_at IS NULL) as listeners_count
        FROM inserted_event e
        JOIN users host ON host.id = e.host_id
        LEFT JOIN event_participants ep ON ep.event_id = e.id
        CROSS JOIN inserted_participant
        GROUP BY e.id,
                 e.title,
                 e.description,
                 e.host_id,
                 e.post_id,
                 e.provider_room_id,
                 e.event_type,
                 e.status,
                 e.visibility,
                 e.created_at,
                 e.started_at,
                 e.ended_at,
                 host.username,
                 host.display_name,
                 host.avatar_url,
                 host.avatar_color,
                 host.avatar_initials
        LIMIT 1
      `)

      return NextResponse.json({
        event: mapEventSummaryRow(rows[0]),
      }, { status: 201 })
    } catch (error) {
      console.error('Event create error:', error)
      return NextResponse.json({ error: 'Failed to create event' }, { status: 500 })
    }
  })
}
