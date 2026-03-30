import type { NextRequest } from 'next/server'
import { withDbRetry } from '@/lib/server/db'

export type SecurityEventType =
  | 'failed_login'
  | 'suspicious_repeated_attempt'
  | 'email_change_requested'
  | 'email_changed'
  | 'password_change_requested'
  | 'password_changed'
  | 'logout_all_devices'

type SecurityEventMetadata = Record<string, unknown>

function trimToLength(value: string | null | undefined, maxLength: number) {
  if (!value) {
    return null
  }

  return value.slice(0, maxLength)
}

function getRequestIp(request?: NextRequest | null) {
  if (!request) {
    return null
  }

  const forwardedFor = request.headers.get('x-forwarded-for')
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim()
    if (first) {
      return first
    }
  }

  return request.headers.get('x-real-ip')?.trim() || null
}

export function maskEmail(email: string) {
  const normalized = email.trim().toLowerCase()
  const [localPart, domain] = normalized.split('@')

  if (!localPart || !domain) {
    return normalized
  }

  if (localPart.length <= 2) {
    return `${localPart[0] ?? '*'}*@${domain}`
  }

  return `${localPart.slice(0, 2)}***@${domain}`
}

export async function logSecurityEvent(input: {
  eventType: SecurityEventType
  request?: NextRequest | null
  userId?: string | null
  metadata?: SecurityEventMetadata
}) {
  const userAgent = trimToLength(input.request?.headers.get('user-agent'), 512)
  const ipAddress = trimToLength(getRequestIp(input.request), 128)
  const metadata = input.metadata ?? {}

  await withDbRetry((db) => db`
    INSERT INTO security_events (user_id, event_type, ip_address, user_agent, metadata)
    VALUES (
      ${input.userId ?? null},
      ${input.eventType},
      ${ipAddress},
      ${userAgent},
      ${JSON.stringify(metadata)}::jsonb
    )
  `)
}

export async function logSecurityEventSafely(input: {
  eventType: SecurityEventType
  request?: NextRequest | null
  userId?: string | null
  metadata?: SecurityEventMetadata
}) {
  try {
    await logSecurityEvent(input)
  } catch (error) {
    console.error('Security event log error:', error)
  }
}
