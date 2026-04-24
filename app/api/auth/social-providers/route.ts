import { NextResponse } from 'next/server'
import { getSocialProviderAvailability } from '@/lib/server/auth/env'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0, must-revalidate' }

export async function GET() {
  return NextResponse.json(getSocialProviderAvailability(), {
    headers: NO_STORE_HEADERS,
  })
}
