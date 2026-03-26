import { NextRequest, NextResponse } from 'next/server'
import { createInternalApiUnauthorizedResponse, isInternalApiAuthorized } from '@/lib/server/internal-api'
import {
  loadActiveFeedUserIds,
  refreshForYouCandidateSet,
  refreshForYouCandidateSets,
} from '@/lib/server/feed/for-you-pipeline'
import { getFeedPrecomputeConfig, isFeedPrecomputeEnabled } from '@/lib/server/feed/config'
import { observeRoute } from '@/lib/server/observability/request'

async function handleRecompute(request: NextRequest) {
  if (!isFeedPrecomputeEnabled()) {
    return NextResponse.json({ ok: true, skipped: true, reason: 'feed precompute disabled' })
  }

  if (!isInternalApiAuthorized(request)) {
    return createInternalApiUnauthorizedResponse()
  }

  const { searchParams } = new URL(request.url)
  const requestedUserId = searchParams.get('userId')
  const requestedLimit = Number.parseInt(searchParams.get('limit') ?? '', 10)
  const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, 200)
    : getFeedPrecomputeConfig().cronBatchSize
  const includeGuest = searchParams.get('includeGuest') !== '0'

  if (requestedUserId) {
    const candidateSet = await refreshForYouCandidateSet(requestedUserId)
    return NextResponse.json({
      ok: true,
      users: requestedUserId ? [requestedUserId] : [],
      includeGuest: false,
      snapshotAt: candidateSet?.snapshotAt ?? null,
      candidateCount: candidateSet?.candidates.length ?? 0,
    })
  }

  const userIds = await loadActiveFeedUserIds(limit)
  const targets = includeGuest ? [null, ...userIds] : userIds
  await refreshForYouCandidateSets(targets)

  return NextResponse.json({
    ok: true,
    users: userIds,
    includeGuest,
    count: userIds.length + (includeGuest ? 1 : 0),
  })
}

export async function GET(request: NextRequest) {
  return observeRoute('api.internal.feed.recompute', () => handleRecompute(request))
}

export async function POST(request: NextRequest) {
  return observeRoute('api.internal.feed.recompute', () => handleRecompute(request))
}
