import { NextRequest, NextResponse } from 'next/server'

import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import {
  createEventInviteToken,
  loadEventInvitePreviewByToken,
} from '@/lib/events/invites'
import { isUuid } from '@/lib/events/types'

export async function GET(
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

    const inviteToken = request.nextUrl.searchParams.get('token') ?? request.nextUrl.searchParams.get('invite')
    const event = await withDbRetry((db) => loadEventInvitePreviewByToken(db, eventId, inviteToken))
    if (!event) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 })
    }

    return NextResponse.json({ event })
  } catch (error) {
    console.error('Event invite preview error:', error)
    return NextResponse.json({ error: 'Failed to load event invite' }, { status: 500 })
  }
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
    if (!isUuid(eventId)) {
      return NextResponse.json({ error: 'Invalid event id' }, { status: 400 })
    }

    const invite = await withDbRetry((db) => createEventInviteToken({
      db,
      eventId,
      hostUserId: session.userId,
      origin: request.nextUrl.origin,
    }))

    if (!invite) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 })
    }

    return NextResponse.json({
      token: invite.token,
      inviteUrl: invite.inviteUrl,
    }, { status: 201 })
  } catch (error) {
    console.error('Event invite create error:', error)
    return NextResponse.json({ error: 'Failed to create event invite' }, { status: 500 })
  }
}
