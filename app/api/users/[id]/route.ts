import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { loadCachedPublicProfileById, loadFollowStatus } from '@/lib/server/profile'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    const { id: userId } = await params

    const profile = await loadCachedPublicProfileById(userId)
    if (!profile) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const followStatus = session ? await loadFollowStatus(session.userId, userId) : 'none'
    return NextResponse.json({
      user: {
        ...profile,
        is_following: followStatus === 'accepted',
        follow_status: followStatus,
      },
    })
  } catch (error) {
    console.error('User fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch user' }, { status: 500 })
  }
}
