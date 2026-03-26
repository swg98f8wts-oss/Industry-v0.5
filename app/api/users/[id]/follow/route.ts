import { after, NextRequest, NextResponse } from 'next/server'
import { withDbRetry } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { getBackgroundJobConfig } from '@/lib/server/jobs/config'
import { enqueueBackgroundJob } from '@/lib/server/jobs/queue'
import { processPendingBackgroundJobsSafely } from '@/lib/server/jobs/processor'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id: targetUserId } = await params

    if (session.userId === targetUserId) {
      return NextResponse.json({ error: 'Cannot follow yourself' }, { status: 400 })
    }

    const rows = await withDbRetry((db) => db`
      WITH deleted AS (
        DELETE FROM follows
        WHERE follower_id = ${session.userId}
          AND following_id = ${targetUserId}
        RETURNING 1
      ),
      inserted AS (
        INSERT INTO follows (follower_id, following_id)
        SELECT ${session.userId}, ${targetUserId}
        WHERE NOT EXISTS (SELECT 1 FROM deleted)
        RETURNING 1
      )
      SELECT EXISTS (SELECT 1 FROM inserted) as following
    `)

    const following = Boolean(rows[0]?.following)
    try {
      await enqueueBackgroundJob('follow_side_effects', {
        actorUserId: session.userId,
        targetUserId,
        following,
      })
    } catch (jobError) {
      console.error('Follow side-effect job enqueue error:', jobError)
    }

    after(async () => {
      await processPendingBackgroundJobsSafely({
        limit: getBackgroundJobConfig().immediateBatchSize,
      })
    })

    return NextResponse.json({ following })
  } catch (error) {
    console.error('Follow error:', error)
    return NextResponse.json({ error: 'Failed to toggle follow' }, { status: 500 })
  }
}
