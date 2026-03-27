import { NextRequest, NextResponse } from 'next/server'
import { createInternalApiUnauthorizedResponse, isInternalApiAuthorized } from '@/lib/server/internal-api'
import { getBackgroundJobConfig } from '@/lib/server/jobs/config'
import { processScheduledBackgroundJobsSafely } from '@/lib/server/jobs/processor'
import { observeRoute } from '@/lib/server/observability/request'

async function handleProcessJobs(request: NextRequest) {
  if (!isInternalApiAuthorized(request)) {
    return createInternalApiUnauthorizedResponse()
  }

  const { searchParams } = new URL(request.url)
  const requestedLimit = Number.parseInt(searchParams.get('limit') ?? '', 10)
  const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, 100)
    : getBackgroundJobConfig().batchSize

  const result = await processScheduledBackgroundJobsSafely({ limit })

  return NextResponse.json({
    ok: true,
    ...result,
  })
}

export async function GET(request: NextRequest) {
  return observeRoute('api.internal.jobs.process', () => handleProcessJobs(request))
}

export async function POST(request: NextRequest) {
  return observeRoute('api.internal.jobs.process', () => handleProcessJobs(request))
}
