import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_NO_STORE_HEADERS, createAdminErrorResponse, listAdminAuditLogs, requireAdminApi } from '@/lib/admin'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminApi(request, ['owner', 'admin'])
    if (auth.response) return auth.response

    const audit = await listAdminAuditLogs(new URL(request.url).searchParams)
    return NextResponse.json({ audit }, { headers: ADMIN_NO_STORE_HEADERS })
  } catch (error) {
    return createAdminErrorResponse(error)
  }
}
