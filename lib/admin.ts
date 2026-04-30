import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { withDbRetry } from '@/lib/db'
import { toBool, toInt } from '@/lib/normalize'
import type { DatabaseClient } from '@/lib/server/db'
import { readBooleanEnv } from '@/lib/server/env'

export const ADMIN_ROLES = ['owner', 'admin', 'moderator', 'editor'] as const
export const USER_ROLES = ['user', ...ADMIN_ROLES] as const
export const USER_MODERATION_STATUSES = ['active', 'limited', 'suspended'] as const
export const POST_MODERATION_STATUSES = ['visible', 'hidden', 'deleted'] as const
export const REPORT_STATUSES = ['open', 'reviewing', 'resolved', 'rejected'] as const

export type AdminRole = (typeof ADMIN_ROLES)[number]
export type UserRole = (typeof USER_ROLES)[number]
export type UserModerationStatus = (typeof USER_MODERATION_STATUSES)[number]
export type PostModerationStatus = (typeof POST_MODERATION_STATUSES)[number]
export type ReportStatus = (typeof REPORT_STATUSES)[number]
export type AdminWriteAction =
  | 'change_user_role'
  | 'suspend_user'
  | 'unsuspend_user'
  | 'limit_user'
  | 'unlimit_user'
  | 'hide_post'
  | 'restore_post'
  | 'mark_sensitive'
  | 'unmark_sensitive'
  | 'change_report_status'
  | 'add_moderator_note'

export type AdminUser = {
  id: string
  username: string
  display_name: string
  email: string
  role: UserRole
  status: UserModerationStatus
  suspended_at: string | null
  suspended_by: string | null
  suspension_reason: string | null
  created_at: string
  posts_count: number
  reports_count: number
}

export type AdminSessionUser = Pick<AdminUser, 'id' | 'username' | 'display_name' | 'email' | 'role' | 'status'>

export type AdminPost = {
  id: string
  content: string
  content_preview: string
  user_id: string
  username: string
  display_name: string
  created_at: string
  status: PostModerationStatus
  hidden_at: string | null
  hidden_by: string | null
  hidden_by_username: string | null
  hidden_reason: string | null
  is_sensitive: boolean
  reports_count: number
}

export type AdminReportTargetType = 'post' | 'comment'

export type AdminReport = {
  id: string
  target_type: AdminReportTargetType
  target_id: string
  target_owner_id: string
  target_owner_username: string
  target_owner_display_name: string
  parent_post_id: string | null
  reporter_user_id: string
  reporter_username: string
  reporter_display_name: string
  status: ReportStatus
  moderator_id: string | null
  moderator_username: string | null
  moderator_note: string | null
  resolved_at: string | null
  created_at: string
  target_preview: string
}

export type AdminAuditLog = {
  id: string
  admin_user_id: string | null
  admin_username: string | null
  action: string
  entity_type: string
  entity_id: string
  before_json: Record<string, unknown> | null
  after_json: Record<string, unknown> | null
  reason: string | null
  ip_address: string | null
  user_agent: string | null
  created_at: string
}

export type AdminStats = {
  total_users: number
  new_users_24h: number
  total_posts: number
  posts_24h: number
  open_reports: number
  moderated_users: number
  hidden_posts: number
}

export class AdminActionError extends Error {
  status: number

  constructor(message: string, status = 400) {
    super(message)
    this.name = 'AdminActionError'
    this.status = status
  }
}

export const ADMIN_NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0, must-revalidate',
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function includesValue<T extends readonly string[]>(values: T, value: string): value is T[number] {
  return values.includes(value)
}

function normalizeRole(value: unknown): UserRole {
  const role = typeof value === 'string' ? value : 'user'
  return includesValue(USER_ROLES, role) ? role : 'user'
}

function normalizeAdminRole(value: unknown): AdminRole | null {
  const role = typeof value === 'string' ? value : ''
  return includesValue(ADMIN_ROLES, role) ? role : null
}

function normalizeUserStatus(value: unknown): UserModerationStatus {
  const status = typeof value === 'string' ? value : 'active'
  return includesValue(USER_MODERATION_STATUSES, status) ? status : 'active'
}

function normalizePostStatus(value: unknown): PostModerationStatus {
  const status = typeof value === 'string' ? value : 'visible'
  return includesValue(POST_MODERATION_STATUSES, status) ? status : 'visible'
}

function normalizeReportStatus(value: unknown): ReportStatus {
  const status = typeof value === 'string' ? value : 'open'
  return includesValue(REPORT_STATUSES, status) ? status : 'open'
}

function sanitizeReason(reason: string) {
  return reason.trim().replace(/\s+/g, ' ').slice(0, 1000)
}

function normalizeSearchParam(value: string | null, maxLength = 120) {
  const normalized = (value ?? '').trim()
  return normalized.length > maxLength ? normalized.slice(0, maxLength) : normalized
}

function normalizeLimit(value: string | null, fallback = 50, max = 100) {
  const parsed = Number(value ?? '')
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback
  }
  return Math.min(Math.floor(parsed), max)
}

function safeDate(value: unknown) {
  return value ? String(value) : null
}

function getRequestIp(request: NextRequest) {
  const forwardedFor = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwardedFor || request.headers.get('x-real-ip') || null
}

function getRequestUserAgent(request: NextRequest) {
  const userAgent = request.headers.get('user-agent')
  return userAgent ? userAgent.slice(0, 500) : null
}

function toJsonValue(value: Record<string, unknown>) {
  return value as Parameters<DatabaseClient['json']>[0]
}

function toAdminUser(row: Record<string, unknown>): AdminUser {
  return {
    id: String(row.id ?? ''),
    username: String(row.username ?? ''),
    display_name: String(row.display_name ?? ''),
    email: String(row.email ?? ''),
    role: normalizeRole(row.role),
    status: normalizeUserStatus(row.moderation_status ?? row.status),
    suspended_at: safeDate(row.suspended_at),
    suspended_by: safeDate(row.suspended_by),
    suspension_reason: typeof row.suspension_reason === 'string' ? row.suspension_reason : null,
    created_at: String(row.created_at ?? ''),
    posts_count: toInt(row.posts_count),
    reports_count: toInt(row.reports_count),
  }
}

function toAdminPost(row: Record<string, unknown>): AdminPost {
  const content = String(row.content ?? '')
  return {
    id: String(row.id ?? ''),
    content,
    content_preview: content.length > 180 ? `${content.slice(0, 177)}...` : content,
    user_id: String(row.user_id ?? ''),
    username: String(row.username ?? ''),
    display_name: String(row.display_name ?? ''),
    created_at: String(row.created_at ?? ''),
    status: normalizePostStatus(row.moderation_status ?? row.status),
    hidden_at: safeDate(row.hidden_at),
    hidden_by: safeDate(row.hidden_by),
    hidden_by_username: typeof row.hidden_by_username === 'string' ? row.hidden_by_username : null,
    hidden_reason: typeof row.hidden_reason === 'string' ? row.hidden_reason : null,
    is_sensitive: toBool(row.is_sensitive),
    reports_count: toInt(row.reports_count),
  }
}

function toAdminReport(row: Record<string, unknown>): AdminReport {
  const targetType = row.target_type === 'comment' ? 'comment' : 'post'
  return {
    id: String(row.id ?? ''),
    target_type: targetType,
    target_id: String(row.target_id ?? ''),
    target_owner_id: String(row.target_owner_id ?? ''),
    target_owner_username: String(row.target_owner_username ?? ''),
    target_owner_display_name: String(row.target_owner_display_name ?? ''),
    parent_post_id: safeDate(row.parent_post_id),
    reporter_user_id: String(row.reporter_user_id ?? ''),
    reporter_username: String(row.reporter_username ?? ''),
    reporter_display_name: String(row.reporter_display_name ?? ''),
    status: normalizeReportStatus(row.status),
    moderator_id: safeDate(row.moderator_id),
    moderator_username: typeof row.moderator_username === 'string' ? row.moderator_username : null,
    moderator_note: typeof row.moderator_note === 'string' ? row.moderator_note : null,
    resolved_at: safeDate(row.resolved_at),
    created_at: String(row.created_at ?? ''),
    target_preview: String(row.target_preview ?? ''),
  }
}

function toAuditLog(row: Record<string, unknown>): AdminAuditLog {
  return {
    id: String(row.id ?? ''),
    admin_user_id: safeDate(row.admin_user_id),
    admin_username: typeof row.admin_username === 'string' ? row.admin_username : null,
    action: String(row.action ?? ''),
    entity_type: String(row.entity_type ?? ''),
    entity_id: String(row.entity_id ?? ''),
    before_json: row.before_json && typeof row.before_json === 'object'
      ? row.before_json as Record<string, unknown>
      : null,
    after_json: row.after_json && typeof row.after_json === 'object'
      ? row.after_json as Record<string, unknown>
      : null,
    reason: typeof row.reason === 'string' ? row.reason : null,
    ip_address: typeof row.ip_address === 'string' ? row.ip_address : null,
    user_agent: typeof row.user_agent === 'string' ? row.user_agent : null,
    created_at: String(row.created_at ?? ''),
  }
}

export function isAdminPanelEnabled() {
  return readBooleanEnv('ADMIN_PANEL_ENABLED', true)
}

export function isAdminStealthMode() {
  return readBooleanEnv('ADMIN_STEALTH_MODE', false)
}

export function isAdminRole(role: UserRole | string): role is AdminRole {
  return includesValue(ADMIN_ROLES, role)
}

export function hasAdminWriteAccess(role: UserRole) {
  return role === 'owner' || role === 'admin' || role === 'moderator'
}

export function canViewAudit(role: UserRole) {
  return role === 'owner' || role === 'admin'
}

export async function getAdminContext(allowedRoles: readonly AdminRole[] = ADMIN_ROLES): Promise<{
  ok: true
  admin: AdminSessionUser
} | {
  ok: false
  status: number
  message: string
}> {
  if (!isAdminPanelEnabled()) {
    return { ok: false, status: 404, message: 'Not found' }
  }

  const session = await getSession()
  if (!session?.userId) {
    return {
      ok: false,
      status: isAdminStealthMode() ? 404 : 401,
      message: isAdminStealthMode() ? 'Not found' : 'Unauthorized',
    }
  }

  const rows = await withDbRetry((db) => db`
    SELECT id,
           username,
           display_name,
           email,
           role,
           moderation_status
    FROM users
    WHERE id = ${session.userId}
    LIMIT 1
  `)

  const row = rows[0] as Record<string, unknown> | undefined
  const role = normalizeAdminRole(row?.role)
  const status = normalizeUserStatus(row?.moderation_status)

  if (!row || !role || !allowedRoles.includes(role) || status === 'suspended') {
    return {
      ok: false,
      status: isAdminStealthMode() ? 404 : 403,
      message: isAdminStealthMode() ? 'Not found' : 'Forbidden',
    }
  }

  return {
    ok: true,
    admin: {
      id: String(row.id ?? ''),
      username: String(row.username ?? ''),
      display_name: String(row.display_name ?? ''),
      email: String(row.email ?? ''),
      role,
      status,
    },
  }
}

export async function requireAdminApi(
  request: NextRequest,
  allowedRoles: readonly AdminRole[] = ADMIN_ROLES,
) {
  const context = await getAdminContext(allowedRoles)
  if (context.ok) {
    return { admin: context.admin, response: null }
  }

  return {
    admin: null,
    response: NextResponse.json(
      { error: context.message },
      { status: context.status, headers: ADMIN_NO_STORE_HEADERS },
    ),
  }
}

export function assertAdminSameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  const referer = request.headers.get('referer')
  const requestOrigin = new URL(request.url).origin

  if (origin) {
    return origin === requestOrigin
  }

  if (!referer) {
    return false
  }

  try {
    return new URL(referer).origin === requestOrigin
  } catch {
    return false
  }
}

export function createAdminErrorResponse(error: unknown) {
  if (error instanceof AdminActionError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status, headers: ADMIN_NO_STORE_HEADERS },
    )
  }

  console.error('Admin API error:', error instanceof Error ? error.message : error)
  return NextResponse.json(
    { error: 'Admin request failed' },
    { status: 500, headers: ADMIN_NO_STORE_HEADERS },
  )
}

async function writeAdminAuditLog(
  db: DatabaseClient,
  request: NextRequest,
  input: {
    adminUserId: string
    action: AdminWriteAction
    entityType: string
    entityId: string
    before: Record<string, unknown> | null
    after: Record<string, unknown> | null
    reason: string
  },
) {
  await db`
    INSERT INTO admin_audit_logs (
      admin_user_id,
      action,
      entity_type,
      entity_id,
      before_json,
      after_json,
      reason,
      ip_address,
      user_agent
    )
    VALUES (
      ${input.adminUserId},
      ${input.action},
      ${input.entityType},
      ${input.entityId},
      ${input.before === null ? null : db.json(toJsonValue(input.before))},
      ${input.after === null ? null : db.json(toJsonValue(input.after))},
      ${sanitizeReason(input.reason)},
      ${getRequestIp(request)},
      ${getRequestUserAgent(request)}
    )
  `
}

function userAuditSnapshot(user: AdminUser | Record<string, unknown>) {
  const row = user as Record<string, unknown>
  return {
    id: String(row.id ?? ''),
    username: String(row.username ?? ''),
    role: normalizeRole(row.role),
    status: normalizeUserStatus(row.moderation_status ?? row.status),
    suspended_at: safeDate(row.suspended_at),
    suspended_by: safeDate(row.suspended_by),
    suspension_reason: typeof row.suspension_reason === 'string' ? row.suspension_reason : null,
  }
}

function postAuditSnapshot(post: AdminPost | Record<string, unknown>) {
  const row = post as Record<string, unknown>
  return {
    id: String(row.id ?? ''),
    user_id: String(row.user_id ?? ''),
    status: normalizePostStatus(row.moderation_status ?? row.status),
    hidden_at: safeDate(row.hidden_at),
    hidden_by: safeDate(row.hidden_by),
    hidden_reason: typeof row.hidden_reason === 'string' ? row.hidden_reason : null,
    is_sensitive: toBool(row.is_sensitive),
  }
}

function reportAuditSnapshot(report: AdminReport | Record<string, unknown>) {
  return {
    id: String(report.id ?? ''),
    target_type: report.target_type === 'comment' ? 'comment' : 'post',
    target_id: String(report.target_id ?? ''),
    status: normalizeReportStatus(report.status),
    moderator_id: safeDate(report.moderator_id),
    moderator_note: typeof report.moderator_note === 'string' ? report.moderator_note : null,
    resolved_at: safeDate(report.resolved_at),
  }
}

async function countUsersByRole(db: DatabaseClient, role: UserRole, excludeUserId?: string) {
  const rows = await db`
    SELECT COUNT(*)::int as count
    FROM users
    WHERE role = ${role}
      ${excludeUserId ? db`AND id <> ${excludeUserId}` : db``}
  `
  return toInt(rows[0]?.count)
}

async function countElevatedUsers(db: DatabaseClient, excludeUserId?: string) {
  const rows = await db`
    SELECT COUNT(*)::int as count
    FROM users
    WHERE role IN ('owner', 'admin')
      ${excludeUserId ? db`AND id <> ${excludeUserId}` : db``}
  `
  return toInt(rows[0]?.count)
}

function assertCanChangeUserRole(admin: AdminSessionUser, target: AdminUser, nextRole: UserRole) {
  if (admin.role !== 'owner' && admin.role !== 'admin') {
    throw new AdminActionError('Only owners and admins can change roles', 403)
  }

  if (admin.role === 'admin' && (target.role === 'owner' || nextRole === 'owner')) {
    throw new AdminActionError('Admins cannot change owner accounts', 403)
  }
}

function assertCanModerateUser(admin: AdminSessionUser, target: AdminUser) {
  if (admin.id === target.id) {
    throw new AdminActionError('You cannot moderate your own account', 400)
  }

  if (admin.role === 'owner') {
    return
  }

  if (admin.role === 'admin') {
    if (target.role === 'owner') {
      throw new AdminActionError('Admins cannot moderate owner accounts', 403)
    }
    return
  }

  if (admin.role === 'moderator' && (target.role === 'user' || target.role === 'editor')) {
    return
  }

  throw new AdminActionError('Insufficient role for user moderation', 403)
}

export async function listAdminUsers(searchParams: URLSearchParams) {
  const query = normalizeSearchParam(searchParams.get('q'))
  const queryLower = query.toLowerCase()
  const role = searchParams.get('role')
  const status = searchParams.get('status')
  const limit = normalizeLimit(searchParams.get('limit'))
  const containsPattern = `%${queryLower}%`
  const idQuery = UUID_PATTERN.test(query) ? query : null
  const roleFilter = role && includesValue(USER_ROLES, role) ? role : null
  const statusFilter = status && includesValue(USER_MODERATION_STATUSES, status) ? status : null

  const rows = await withDbRetry((db) => db`
    WITH user_post_counts AS (
      SELECT user_id, COUNT(*)::int as posts_count
      FROM posts
      GROUP BY user_id
    ),
    post_report_counts AS (
      SELECT p.user_id, COUNT(*)::int as reports_count
      FROM post_reports pr
      JOIN posts p ON p.id = pr.post_id
      GROUP BY p.user_id
    ),
    comment_report_counts AS (
      SELECT c.user_id, COUNT(*)::int as reports_count
      FROM comment_reports cr
      JOIN comments c ON c.id = cr.comment_id
      GROUP BY c.user_id
    )
    SELECT u.id,
           u.username,
           u.display_name,
           u.email,
           u.role,
           u.moderation_status,
           u.suspended_at,
           u.suspended_by,
           u.suspension_reason,
           u.created_at,
           COALESCE(upc.posts_count, 0)::int as posts_count,
           (COALESCE(prc.reports_count, 0) + COALESCE(crc.reports_count, 0))::int as reports_count
    FROM users u
    LEFT JOIN user_post_counts upc ON upc.user_id = u.id
    LEFT JOIN post_report_counts prc ON prc.user_id = u.id
    LEFT JOIN comment_report_counts crc ON crc.user_id = u.id
    WHERE ${query
      ? db`(
          lower(u.username) LIKE ${containsPattern}
          OR lower(u.display_name) LIKE ${containsPattern}
          OR lower(u.email) LIKE ${containsPattern}
          OR ${idQuery ? db`u.id = ${idQuery}` : db`false`}
        )`
      : db`true`}
      AND ${roleFilter ? db`u.role = ${roleFilter}` : db`true`}
      AND ${statusFilter ? db`u.moderation_status = ${statusFilter}` : db`true`}
    ORDER BY u.created_at DESC, u.id DESC
    LIMIT ${limit}
  `)

  return (rows as Array<Record<string, unknown>>).map(toAdminUser)
}

export async function getAdminUser(userId: string) {
  if (!UUID_PATTERN.test(userId)) {
    return null
  }

  const rows = await withDbRetry((db) => db`
    WITH user_post_counts AS (
      SELECT user_id, COUNT(*)::int as posts_count
      FROM posts
      WHERE user_id = ${userId}
      GROUP BY user_id
    ),
    post_report_counts AS (
      SELECT p.user_id, COUNT(*)::int as reports_count
      FROM post_reports pr
      JOIN posts p ON p.id = pr.post_id
      WHERE p.user_id = ${userId}
      GROUP BY p.user_id
    ),
    comment_report_counts AS (
      SELECT c.user_id, COUNT(*)::int as reports_count
      FROM comment_reports cr
      JOIN comments c ON c.id = cr.comment_id
      WHERE c.user_id = ${userId}
      GROUP BY c.user_id
    )
    SELECT u.id,
           u.username,
           u.display_name,
           u.email,
           u.role,
           u.moderation_status,
           u.suspended_at,
           u.suspended_by,
           u.suspension_reason,
           u.created_at,
           COALESCE(upc.posts_count, 0)::int as posts_count,
           (COALESCE(prc.reports_count, 0) + COALESCE(crc.reports_count, 0))::int as reports_count
    FROM users u
    LEFT JOIN user_post_counts upc ON upc.user_id = u.id
    LEFT JOIN post_report_counts prc ON prc.user_id = u.id
    LEFT JOIN comment_report_counts crc ON crc.user_id = u.id
    WHERE u.id = ${userId}
    LIMIT 1
  `)

  return rows[0] ? toAdminUser(rows[0] as Record<string, unknown>) : null
}

export async function updateAdminUser(
  request: NextRequest,
  admin: AdminSessionUser,
  userId: string,
  input: {
    role?: UserRole
    action?: 'suspend' | 'unsuspend' | 'limit' | 'unlimit'
    reason: string
  },
) {
  if (!UUID_PATTERN.test(userId)) {
    throw new AdminActionError('User not found', 404)
  }

  const reason = sanitizeReason(input.reason)
  if (reason.length < 3) {
    throw new AdminActionError('Reason is required', 400)
  }

  if (input.role && input.action) {
    throw new AdminActionError('Submit one admin action at a time', 400)
  }

  if (!input.role && !input.action) {
    throw new AdminActionError('No user action requested', 400)
  }

  return withDbRetry((db) => db.begin(async (tx) => {
    const sql = tx as unknown as DatabaseClient
    const before = await getAdminUserForUpdate(sql, userId)
    if (!before) {
      throw new AdminActionError('User not found', 404)
    }

    if (input.role) {
      assertCanChangeUserRole(admin, before, input.role)

      if (before.role === 'owner' && input.role !== 'owner') {
        const otherOwners = await countUsersByRole(sql, 'owner', before.id)
        if (otherOwners < 1) {
          throw new AdminActionError('Cannot demote the last owner', 400)
        }
      }

      if (admin.id === before.id && (before.role === 'owner' || before.role === 'admin') && input.role !== 'owner' && input.role !== 'admin') {
        const otherElevatedUsers = await countElevatedUsers(sql, before.id)
        if (otherElevatedUsers < 1) {
          throw new AdminActionError('Cannot remove the last owner/admin role', 400)
        }
      }

      await sql`
        UPDATE users
        SET role = ${input.role},
            updated_at = NOW()
        WHERE id = ${before.id}
      `

      const after = await getAdminUserForUpdate(sql, before.id)
      if (!after) {
        throw new AdminActionError('User not found after update', 404)
      }

      await writeAdminAuditLog(sql, request, {
        adminUserId: admin.id,
        action: 'change_user_role',
        entityType: 'user',
        entityId: before.id,
        before: userAuditSnapshot(before),
        after: userAuditSnapshot(after),
        reason,
      })

      return after
    }

    assertCanModerateUser(admin, before)

    if (before.role === 'owner') {
      const otherOwners = await countUsersByRole(sql, 'owner', before.id)
      if (otherOwners < 1) {
        throw new AdminActionError('Cannot block the last owner', 400)
      }
    }

    const action = input.action
    const nextStatus: UserModerationStatus =
      action === 'suspend' ? 'suspended'
        : action === 'limit' ? 'limited'
          : 'active'

    await sql`
      UPDATE users
      SET moderation_status = ${nextStatus},
          suspended_at = ${nextStatus === 'active' ? null : new Date().toISOString()},
          suspended_by = ${nextStatus === 'active' ? null : admin.id},
          suspension_reason = ${nextStatus === 'active' ? null : reason},
          updated_at = NOW()
      WHERE id = ${before.id}
    `

    const after = await getAdminUserForUpdate(sql, before.id)
    if (!after) {
      throw new AdminActionError('User not found after update', 404)
    }

    const auditAction: AdminWriteAction =
      action === 'suspend' ? 'suspend_user'
        : action === 'unsuspend' ? 'unsuspend_user'
          : action === 'limit' ? 'limit_user'
            : 'unlimit_user'

    await writeAdminAuditLog(sql, request, {
      adminUserId: admin.id,
      action: auditAction,
      entityType: 'user',
      entityId: before.id,
      before: userAuditSnapshot(before),
      after: userAuditSnapshot(after),
      reason,
    })

    return after
  }))
}

async function getAdminUserForUpdate(db: DatabaseClient, userId: string) {
  const rows = await db`
    SELECT id,
           username,
           display_name,
           email,
           role,
           moderation_status,
           suspended_at,
           suspended_by,
           suspension_reason,
           created_at,
           0::int as posts_count,
           0::int as reports_count
    FROM users
    WHERE id = ${userId}
    LIMIT 1
    FOR UPDATE
  `

  return rows[0] ? toAdminUser(rows[0] as Record<string, unknown>) : null
}

export async function listAdminPosts(searchParams: URLSearchParams) {
  const query = normalizeSearchParam(searchParams.get('q'))
  const queryLower = query.toLowerCase()
  const filter = searchParams.get('filter')
  const limit = normalizeLimit(searchParams.get('limit'))
  const containsPattern = `%${queryLower}%`
  const idQuery = UUID_PATTERN.test(query) ? query : null

  const rows = await withDbRetry((db) => db`
    WITH report_counts AS (
      SELECT post_id, COUNT(*)::int as reports_count
      FROM post_reports
      GROUP BY post_id
    )
    SELECT p.id,
           p.content,
           p.user_id,
           u.username,
           u.display_name,
           p.created_at,
           p.moderation_status,
           p.hidden_at,
           p.hidden_by,
           hidden_by.username as hidden_by_username,
           p.hidden_reason,
           p.is_sensitive,
           COALESCE(rc.reports_count, 0)::int as reports_count
    FROM posts p
    JOIN users u ON u.id = p.user_id
    LEFT JOIN users hidden_by ON hidden_by.id = p.hidden_by
    LEFT JOIN report_counts rc ON rc.post_id = p.id
    WHERE ${query
      ? db`(
          lower(p.content) LIKE ${containsPattern}
          OR lower(u.username) LIKE ${containsPattern}
          OR lower(u.display_name) LIKE ${containsPattern}
          OR ${idQuery ? db`p.id = ${idQuery}` : db`false`}
        )`
      : db`true`}
      AND ${filter === 'reported' ? db`COALESCE(rc.reports_count, 0) > 0` : db`true`}
      AND ${filter === 'hidden' ? db`p.moderation_status = 'hidden'` : db`true`}
      AND ${filter === 'deleted' ? db`p.moderation_status = 'deleted'` : db`true`}
      AND ${filter === 'sensitive' ? db`p.is_sensitive = true` : db`true`}
      AND ${filter === 'visible' ? db`p.moderation_status = 'visible'` : db`true`}
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT ${limit}
  `)

  return (rows as Array<Record<string, unknown>>).map(toAdminPost)
}

export async function getAdminPost(postId: string) {
  if (!UUID_PATTERN.test(postId)) {
    return null
  }

  const rows = await withDbRetry((db) => db`
    WITH report_counts AS (
      SELECT post_id, COUNT(*)::int as reports_count
      FROM post_reports
      WHERE post_id = ${postId}
      GROUP BY post_id
    )
    SELECT p.id,
           p.content,
           p.user_id,
           u.username,
           u.display_name,
           p.created_at,
           p.moderation_status,
           p.hidden_at,
           p.hidden_by,
           hidden_by.username as hidden_by_username,
           p.hidden_reason,
           p.is_sensitive,
           COALESCE(rc.reports_count, 0)::int as reports_count
    FROM posts p
    JOIN users u ON u.id = p.user_id
    LEFT JOIN users hidden_by ON hidden_by.id = p.hidden_by
    LEFT JOIN report_counts rc ON rc.post_id = p.id
    WHERE p.id = ${postId}
    LIMIT 1
  `)

  return rows[0] ? toAdminPost(rows[0] as Record<string, unknown>) : null
}

export async function updateAdminPost(
  request: NextRequest,
  admin: AdminSessionUser,
  postId: string,
  input: {
    action: 'hide' | 'restore' | 'mark_sensitive' | 'unmark_sensitive'
    reason: string
  },
) {
  if (!hasAdminWriteAccess(admin.role)) {
    throw new AdminActionError('Insufficient role for post moderation', 403)
  }

  if (!UUID_PATTERN.test(postId)) {
    throw new AdminActionError('Post not found', 404)
  }

  const reason = sanitizeReason(input.reason)
  if (reason.length < 3) {
    throw new AdminActionError('Reason is required', 400)
  }

  return withDbRetry((db) => db.begin(async (tx) => {
    const sql = tx as unknown as DatabaseClient
    const before = await getAdminPostForUpdate(sql, postId)
    if (!before) {
      throw new AdminActionError('Post not found', 404)
    }

    if (input.action === 'hide') {
      await sql`
        UPDATE posts
        SET moderation_status = 'hidden',
            hidden_at = NOW(),
            hidden_by = ${admin.id},
            hidden_reason = ${reason}
        WHERE id = ${before.id}
      `
    } else if (input.action === 'restore') {
      await sql`
        UPDATE posts
        SET moderation_status = 'visible',
            hidden_at = NULL,
            hidden_by = NULL,
            hidden_reason = NULL
        WHERE id = ${before.id}
      `
    } else if (input.action === 'mark_sensitive') {
      await sql`
        UPDATE posts
        SET is_sensitive = true
        WHERE id = ${before.id}
      `
    } else {
      await sql`
        UPDATE posts
        SET is_sensitive = false
        WHERE id = ${before.id}
      `
    }

    const after = await getAdminPostForUpdate(sql, before.id)
    if (!after) {
      throw new AdminActionError('Post not found after update', 404)
    }

    const auditAction: AdminWriteAction =
      input.action === 'hide' ? 'hide_post'
        : input.action === 'restore' ? 'restore_post'
          : input.action === 'mark_sensitive' ? 'mark_sensitive'
            : 'unmark_sensitive'

    await writeAdminAuditLog(sql, request, {
      adminUserId: admin.id,
      action: auditAction,
      entityType: 'post',
      entityId: before.id,
      before: postAuditSnapshot(before),
      after: postAuditSnapshot(after),
      reason,
    })

    return after
  }))
}

async function getAdminPostForUpdate(db: DatabaseClient, postId: string) {
  const rows = await db`
    SELECT p.id,
           p.content,
           p.user_id,
           u.username,
           u.display_name,
           p.created_at,
           p.moderation_status,
           p.hidden_at,
           p.hidden_by,
           hidden_by.username as hidden_by_username,
           p.hidden_reason,
           p.is_sensitive,
           0::int as reports_count
    FROM posts p
    JOIN users u ON u.id = p.user_id
    LEFT JOIN users hidden_by ON hidden_by.id = p.hidden_by
    WHERE p.id = ${postId}
    LIMIT 1
    FOR UPDATE OF p
  `

  return rows[0] ? toAdminPost(rows[0] as Record<string, unknown>) : null
}

function reportsUnionQuery(db: DatabaseClient) {
  return db`
    SELECT pr.id,
           'post'::text as target_type,
           pr.post_id as target_id,
           p.user_id as target_owner_id,
           target_owner.username as target_owner_username,
           target_owner.display_name as target_owner_display_name,
           NULL::uuid as parent_post_id,
           pr.user_id as reporter_user_id,
           reporter.username as reporter_username,
           reporter.display_name as reporter_display_name,
           pr.status,
           pr.moderator_id,
           moderator.username as moderator_username,
           pr.moderator_note,
           pr.resolved_at,
           pr.created_at,
           left(p.content, 240) as target_preview
    FROM post_reports pr
    JOIN posts p ON p.id = pr.post_id
    JOIN users target_owner ON target_owner.id = p.user_id
    JOIN users reporter ON reporter.id = pr.user_id
    LEFT JOIN users moderator ON moderator.id = pr.moderator_id
    UNION ALL
    SELECT cr.id,
           'comment'::text as target_type,
           cr.comment_id as target_id,
           c.user_id as target_owner_id,
           target_owner.username as target_owner_username,
           target_owner.display_name as target_owner_display_name,
           c.post_id as parent_post_id,
           cr.user_id as reporter_user_id,
           reporter.username as reporter_username,
           reporter.display_name as reporter_display_name,
           cr.status,
           cr.moderator_id,
           moderator.username as moderator_username,
           cr.moderator_note,
           cr.resolved_at,
           cr.created_at,
           left(c.content, 240) as target_preview
    FROM comment_reports cr
    JOIN comments c ON c.id = cr.comment_id
    JOIN users target_owner ON target_owner.id = c.user_id
    JOIN users reporter ON reporter.id = cr.user_id
    LEFT JOIN users moderator ON moderator.id = cr.moderator_id
  `
}

export async function listAdminReports(searchParams: URLSearchParams) {
  const status = searchParams.get('status')
  const targetType = searchParams.get('target_type')
  const limit = normalizeLimit(searchParams.get('limit'))
  const statusFilter = status && includesValue(REPORT_STATUSES, status) ? status : null
  const targetTypeFilter = targetType === 'post' || targetType === 'comment' ? targetType : null

  const rows = await withDbRetry((db) => db`
    WITH reports AS (${reportsUnionQuery(db)})
    SELECT *
    FROM reports
    WHERE ${statusFilter ? db`status = ${statusFilter}` : db`true`}
      AND ${targetTypeFilter ? db`target_type = ${targetTypeFilter}` : db`true`}
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit}
  `)

  return (rows as Array<Record<string, unknown>>).map(toAdminReport)
}

export async function getAdminReport(reportId: string) {
  if (!UUID_PATTERN.test(reportId)) {
    return null
  }

  const rows = await withDbRetry((db) => db`
    WITH reports AS (${reportsUnionQuery(db)})
    SELECT *
    FROM reports
    WHERE id = ${reportId}
    LIMIT 1
  `)

  return rows[0] ? toAdminReport(rows[0] as Record<string, unknown>) : null
}

export async function updateAdminReport(
  request: NextRequest,
  admin: AdminSessionUser,
  reportId: string,
  input: {
    status?: ReportStatus
    moderator_note?: string | null
    linkedAction?: 'hide_post' | 'suspend_user' | 'reject_report'
    reason: string
  },
) {
  if (!hasAdminWriteAccess(admin.role)) {
    throw new AdminActionError('Insufficient role for report moderation', 403)
  }

  if (!UUID_PATTERN.test(reportId)) {
    throw new AdminActionError('Report not found', 404)
  }

  const reason = sanitizeReason(input.reason)
  if (reason.length < 3) {
    throw new AdminActionError('Reason is required', 400)
  }

  const note = typeof input.moderator_note === 'string'
    ? input.moderator_note.trim().slice(0, 2000)
    : input.moderator_note

  return withDbRetry((db) => db.begin(async (tx) => {
    const sql = tx as unknown as DatabaseClient
    const before = await getAdminReportForUpdate(sql, reportId)
    if (!before) {
      throw new AdminActionError('Report not found', 404)
    }

    const nextStatus = input.linkedAction === 'reject_report'
      ? 'rejected'
      : input.status ?? before.status

    await updateReportRow(sql, before, {
      status: nextStatus,
      moderatorId: admin.id,
      moderatorNote: note === undefined ? before.moderator_note : note,
    })

    const afterReport = await getAdminReportForUpdate(sql, reportId)
    if (!afterReport) {
      throw new AdminActionError('Report not found after update', 404)
    }

    if (before.status !== afterReport.status) {
      await writeAdminAuditLog(sql, request, {
        adminUserId: admin.id,
        action: 'change_report_status',
        entityType: 'report',
        entityId: before.id,
        before: reportAuditSnapshot(before),
        after: reportAuditSnapshot(afterReport),
        reason,
      })
    }

    if (before.moderator_note !== afterReport.moderator_note) {
      await writeAdminAuditLog(sql, request, {
        adminUserId: admin.id,
        action: 'add_moderator_note',
        entityType: 'report',
        entityId: before.id,
        before: reportAuditSnapshot(before),
        after: reportAuditSnapshot(afterReport),
        reason,
      })
    }

    if (input.linkedAction === 'hide_post') {
      const targetPostId = before.target_type === 'post' ? before.target_id : before.parent_post_id
      if (!targetPostId) {
        throw new AdminActionError('No related post to hide', 400)
      }
      const postBefore = await getAdminPostForUpdate(sql, targetPostId)
      if (!postBefore) {
        throw new AdminActionError('Related post not found', 404)
      }
      await sql`
        UPDATE posts
        SET moderation_status = 'hidden',
            hidden_at = NOW(),
            hidden_by = ${admin.id},
            hidden_reason = ${reason}
        WHERE id = ${targetPostId}
      `
      const postAfter = await getAdminPostForUpdate(sql, targetPostId)
      await writeAdminAuditLog(sql, request, {
        adminUserId: admin.id,
        action: 'hide_post',
        entityType: 'post',
        entityId: targetPostId,
        before: postAuditSnapshot(postBefore),
        after: postAfter ? postAuditSnapshot(postAfter) : null,
        reason,
      })
    }

    if (input.linkedAction === 'suspend_user') {
      const targetUser = await getAdminUserForUpdate(sql, before.target_owner_id)
      if (!targetUser) {
        throw new AdminActionError('Related user not found', 404)
      }
      assertCanModerateUser(admin, targetUser)
      if (targetUser.role === 'owner') {
        const otherOwners = await countUsersByRole(sql, 'owner', targetUser.id)
        if (otherOwners < 1) {
          throw new AdminActionError('Cannot block the last owner', 400)
        }
      }
      await sql`
        UPDATE users
        SET moderation_status = 'suspended',
            suspended_at = NOW(),
            suspended_by = ${admin.id},
            suspension_reason = ${reason},
            updated_at = NOW()
        WHERE id = ${targetUser.id}
      `
      const userAfter = await getAdminUserForUpdate(sql, targetUser.id)
      await writeAdminAuditLog(sql, request, {
        adminUserId: admin.id,
        action: 'suspend_user',
        entityType: 'user',
        entityId: targetUser.id,
        before: userAuditSnapshot(targetUser),
        after: userAfter ? userAuditSnapshot(userAfter) : null,
        reason,
      })
    }

    return afterReport
  }))
}

async function getAdminReportForUpdate(db: DatabaseClient, reportId: string) {
  const postRows = await db`
    SELECT pr.id,
           'post'::text as target_type,
           pr.post_id as target_id,
           p.user_id as target_owner_id,
           target_owner.username as target_owner_username,
           target_owner.display_name as target_owner_display_name,
           NULL::uuid as parent_post_id,
           pr.user_id as reporter_user_id,
           reporter.username as reporter_username,
           reporter.display_name as reporter_display_name,
           pr.status,
           pr.moderator_id,
           moderator.username as moderator_username,
           pr.moderator_note,
           pr.resolved_at,
           pr.created_at,
           left(p.content, 240) as target_preview
    FROM post_reports pr
    JOIN posts p ON p.id = pr.post_id
    JOIN users target_owner ON target_owner.id = p.user_id
    JOIN users reporter ON reporter.id = pr.user_id
    LEFT JOIN users moderator ON moderator.id = pr.moderator_id
    WHERE pr.id = ${reportId}
    LIMIT 1
    FOR UPDATE OF pr
  `

  if (postRows[0]) {
    return toAdminReport(postRows[0] as Record<string, unknown>)
  }

  const commentRows = await db`
    SELECT cr.id,
           'comment'::text as target_type,
           cr.comment_id as target_id,
           c.user_id as target_owner_id,
           target_owner.username as target_owner_username,
           target_owner.display_name as target_owner_display_name,
           c.post_id as parent_post_id,
           cr.user_id as reporter_user_id,
           reporter.username as reporter_username,
           reporter.display_name as reporter_display_name,
           cr.status,
           cr.moderator_id,
           moderator.username as moderator_username,
           cr.moderator_note,
           cr.resolved_at,
           cr.created_at,
           left(c.content, 240) as target_preview
    FROM comment_reports cr
    JOIN comments c ON c.id = cr.comment_id
    JOIN users target_owner ON target_owner.id = c.user_id
    JOIN users reporter ON reporter.id = cr.user_id
    LEFT JOIN users moderator ON moderator.id = cr.moderator_id
    WHERE cr.id = ${reportId}
    LIMIT 1
    FOR UPDATE OF cr
  `

  return commentRows[0] ? toAdminReport(commentRows[0] as Record<string, unknown>) : null
}

async function updateReportRow(
  db: DatabaseClient,
  report: AdminReport,
  input: {
    status: ReportStatus
    moderatorId: string
    moderatorNote: string | null
  },
) {
  const resolvedAt = input.status === 'resolved' || input.status === 'rejected'
    ? new Date().toISOString()
    : null

  if (report.target_type === 'post') {
    await db`
      UPDATE post_reports
      SET status = ${input.status},
          moderator_id = ${input.moderatorId},
          moderator_note = ${input.moderatorNote},
          resolved_at = ${resolvedAt}
      WHERE id = ${report.id}
    `
    return
  }

  await db`
    UPDATE comment_reports
    SET status = ${input.status},
        moderator_id = ${input.moderatorId},
        moderator_note = ${input.moderatorNote},
        resolved_at = ${resolvedAt}
    WHERE id = ${report.id}
  `
}

export async function getAdminStats(): Promise<AdminStats> {
  const rows = await withDbRetry((db) => db`
    SELECT
      (SELECT COUNT(*)::int FROM users) as total_users,
      (SELECT COUNT(*)::int FROM users WHERE created_at >= NOW() - INTERVAL '24 hours') as new_users_24h,
      (SELECT COUNT(*)::int FROM posts) as total_posts,
      (SELECT COUNT(*)::int FROM posts WHERE created_at >= NOW() - INTERVAL '24 hours') as posts_24h,
      (
        (SELECT COUNT(*)::int FROM post_reports WHERE status = 'open')
        +
        (SELECT COUNT(*)::int FROM comment_reports WHERE status = 'open')
      ) as open_reports,
      (SELECT COUNT(*)::int FROM users WHERE moderation_status IN ('limited', 'suspended')) as moderated_users,
      (SELECT COUNT(*)::int FROM posts WHERE moderation_status IN ('hidden', 'deleted')) as hidden_posts
  `)

  const row = rows[0] as Record<string, unknown>
  return {
    total_users: toInt(row.total_users),
    new_users_24h: toInt(row.new_users_24h),
    total_posts: toInt(row.total_posts),
    posts_24h: toInt(row.posts_24h),
    open_reports: toInt(row.open_reports),
    moderated_users: toInt(row.moderated_users),
    hidden_posts: toInt(row.hidden_posts),
  }
}

export async function listAdminAuditLogs(searchParams: URLSearchParams) {
  const limit = normalizeLimit(searchParams.get('limit'), 50, 200)
  const entityType = normalizeSearchParam(searchParams.get('entity_type'), 40)
  const action = normalizeSearchParam(searchParams.get('action'), 80)

  const rows = await withDbRetry((db) => db`
    SELECT aal.id,
           aal.admin_user_id,
           admin.username as admin_username,
           aal.action,
           aal.entity_type,
           aal.entity_id,
           aal.before_json,
           aal.after_json,
           aal.reason,
           aal.ip_address,
           aal.user_agent,
           aal.created_at
    FROM admin_audit_logs aal
    LEFT JOIN users admin ON admin.id = aal.admin_user_id
    WHERE ${entityType ? db`aal.entity_type = ${entityType}` : db`true`}
      AND ${action ? db`aal.action = ${action}` : db`true`}
    ORDER BY aal.created_at DESC, aal.id DESC
    LIMIT ${limit}
  `)

  return (rows as Array<Record<string, unknown>>).map(toAuditLog)
}
