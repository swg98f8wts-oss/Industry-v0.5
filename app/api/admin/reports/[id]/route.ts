import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  ADMIN_NO_STORE_HEADERS,
  AdminActionError,
  assertAdminSameOrigin,
  createAdminErrorResponse,
  getAdminReport,
  requireAdminApi,
  updateAdminReport,
} from '@/lib/admin'

export const runtime = 'nodejs'

const reportPatchSchema = z.object({
  status: z.enum(['open', 'reviewing', 'resolved', 'rejected']).optional(),
  moderator_note: z.string().trim().max(2000).nullable().optional(),
  linkedAction: z.enum(['hide_post', 'suspend_user', 'reject_report']).optional(),
  reason: z.string().trim().min(3).max(1000),
}).strict()

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdminApi(request)
    if (auth.response) return auth.response

    const { id } = await params
    const report = await getAdminReport(id)
    if (!report) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404, headers: ADMIN_NO_STORE_HEADERS })
    }

    return NextResponse.json({ report }, { headers: ADMIN_NO_STORE_HEADERS })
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
    const parsed = reportPatchSchema.safeParse(payload)
    if (!parsed.success) {
      throw new AdminActionError(parsed.error.issues[0]?.message ?? 'Invalid payload', 400)
    }

    if (!parsed.data.status && parsed.data.moderator_note === undefined && !parsed.data.linkedAction) {
      throw new AdminActionError('No report action requested', 400)
    }

    const { id } = await params
    const report = await updateAdminReport(request, auth.admin, id, parsed.data)
    return NextResponse.json({ report }, { headers: ADMIN_NO_STORE_HEADERS })
  } catch (error) {
    return createAdminErrorResponse(error)
  }
}
