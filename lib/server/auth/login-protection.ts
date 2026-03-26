import crypto from 'node:crypto'
import { getCacheAdapter } from '@/lib/server/cache'
import { cacheKeys } from '@/lib/server/cache/keys'
import { FAILED_LOGIN_MAX_ATTEMPTS, FAILED_LOGIN_WINDOW_SECONDS } from '@/lib/server/auth/policy'
import { normalizeEmail } from '@/lib/server/validation/common'

type LoginLockState = {
  lockedUntil: number
}

function hashEmail(email: string) {
  return crypto.createHash('sha256').update(normalizeEmail(email)).digest('hex').slice(0, 24)
}

function failedLoginCounterKey(email: string) {
  return cacheKeys.authFailedLoginCounter(hashEmail(email))
}

function failedLoginLockKey(email: string) {
  return cacheKeys.authFailedLoginLock(hashEmail(email))
}

export async function getFailedLoginLockState(email: string) {
  const cache = getCacheAdapter()
  const lock = await cache.get<LoginLockState>(failedLoginLockKey(email))

  if (!lock) {
    return { locked: false as const, retryAfterSeconds: 0 }
  }

  const retryAfterSeconds = Math.max(0, Math.ceil((lock.lockedUntil - Date.now()) / 1000))
  if (retryAfterSeconds <= 0) {
    await cache.delete(failedLoginLockKey(email))
    return { locked: false as const, retryAfterSeconds: 0 }
  }

  return { locked: true as const, retryAfterSeconds }
}

export async function recordFailedLoginAttempt(email: string) {
  const cache = getCacheAdapter()
  const result = await cache.increment(failedLoginCounterKey(email), {
    ttlSeconds: FAILED_LOGIN_WINDOW_SECONDS,
  })

  if (!result) {
    return { locked: false as const, attempts: 0, retryAfterSeconds: 0 }
  }

  const retryAfterSeconds = result.ttlSeconds ?? FAILED_LOGIN_WINDOW_SECONDS
  if (result.value >= FAILED_LOGIN_MAX_ATTEMPTS) {
    await cache.set<LoginLockState>(
      failedLoginLockKey(email),
      { lockedUntil: Date.now() + retryAfterSeconds * 1000 },
      { ttlSeconds: retryAfterSeconds },
    )
  }

  return {
    locked: result.value >= FAILED_LOGIN_MAX_ATTEMPTS,
    attempts: result.value,
    retryAfterSeconds,
  }
}

export async function clearFailedLoginAttempts(email: string) {
  const cache = getCacheAdapter()
  await Promise.all([
    cache.delete(failedLoginCounterKey(email)),
    cache.delete(failedLoginLockKey(email)),
  ])
}
