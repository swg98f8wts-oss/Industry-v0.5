import { NextRequest, NextResponse } from 'next/server'
import { createInternalApiUnauthorizedResponse, isInternalApiAuthorized } from '@/lib/server/internal-api'
import { observeRoute } from '@/lib/server/observability/request'
import { getObservabilitySnapshot } from '@/lib/server/observability/store'

async function handleMetrics(request: NextRequest) {
  if (!isInternalApiAuthorized(request)) {
    return createInternalApiUnauthorizedResponse()
  }

  return NextResponse.json(getObservabilitySnapshot())
}

export async function GET(request: NextRequest) {
  return observeRoute('api.internal.ops.metrics', () => handleMetrics(request))
}

