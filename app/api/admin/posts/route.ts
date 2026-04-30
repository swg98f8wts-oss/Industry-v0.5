import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_NO_STORE_HEADERS, createAdminErrorResponse, listAdminPosts, requireAdminApi } from '@/lib/admin'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminApi(request)
    if (auth.response) return auth.response

    const posts = await listAdminPosts(new URL(request.url).searchParams)
    return NextResponse.json({ posts }, { headers: ADMIN_NO_STORE_HEADERS })
  } catch (error) {
    return createAdminErrorResponse(error)
  }
}
