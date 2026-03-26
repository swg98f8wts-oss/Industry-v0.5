import { NextRequest, NextResponse } from 'next/server'
import { readFirstEnv } from '@/lib/server/env'

function getInternalApiSecrets() {
  return [
    readFirstEnv(['INTERNAL_API_SECRET']),
    readFirstEnv(['FEED_RECOMPUTE_SECRET']),
  ].filter((value): value is string => Boolean(value))
}

export function isInternalApiAuthorized(request: NextRequest) {
  const secrets = getInternalApiSecrets()
  if (secrets.length === 0) {
    return false
  }

  const authorization = request.headers.get('authorization')
  const bearerToken = authorization?.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : null
  const headerSecrets = [
    request.headers.get('x-internal-secret'),
    request.headers.get('x-feed-job-secret'),
  ]

  return [...headerSecrets, bearerToken].some((value) => value !== null && secrets.includes(value))
}

export function createInternalApiUnauthorizedResponse() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}

