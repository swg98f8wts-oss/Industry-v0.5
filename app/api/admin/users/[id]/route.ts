import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  ADMIN_NO_STORE_HEADERS,
  AdminActionError,
  assertAdminSameOrigin,
  createAdminErrorResponse,
  getAdminUser,
  requireAdminApi,
  updateAdminUser,
} from '@/lib/admin'

export const runtime = 'nodejs'

const userPatchSchema = z.object({
  role: z.enum(['user', 'moderator', 'editor', 'admin', 'owner']).optional(),
  action: z.enum(['suspend', 'unsuspend', 'limit', 'unlimit']).optional(),
  reason: z.string().trim().min(3).max(1000),
}).strict()

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdminApi(request)
    if (auth.response) return auth.response

    const { id } = await params
    const user = await getAdminUser(id)
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404, headers: ADMIN_NO_STORE_HEADERS })
    }

    return NextResponse.json({ user }, { headers: ADMIN_NO_STORE_HEADERS })
  } catch (error) {
    return createAdminErrorResponse(error)
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdminApi(request)
    if (auth.response) return auth.response

    if (!assertAdminSameOrigin(request)) {
      throw new AdminActionError('Invalid request origin', 403)
    }

    const payload = await request.json().catch(() => null)
    const parsed = userPatchSchema.safeParse(payload)
    if (!parsed.success) {
      throw new AdminActionError(parsed.error.issues[0]?.message ?? 'Invalid payload', 400)
    }

    const { id } = await params
    const user = await updateAdminUser(request, auth.admin, id, parsed.data)
    return NextResponse.json({ user }, { headers: ADMIN_NO_STORE_HEADERS })
  } catch (error) {
    return createAdminErrorResponse(error)
  }
}
