import { getCacheAdapter, isRedisCacheTemporarilyUnavailable } from '@/lib/server/cache'
import { isCacheEnabled } from '@/lib/server/cache/config'
import { incrementCounter } from '@/lib/server/observability/store'

export function isCacheDegraded() {
  if (!isCacheEnabled()) {
    return false
  }

  return getCacheAdapter().provider === 'redis' && isRedisCacheTemporarilyUnavailable()
}

export async function cacheGet<T>(key: string) {
  if (!isCacheEnabled()) {
    return null as T | null
  }

  return getCacheAdapter().get<T>(key)
}

export async function cacheSet<T>(key: string, value: T, ttlSeconds: number) {
  if (!isCacheEnabled()) {
    return
  }

  await getCacheAdapter().set(key, value, { ttlSeconds })
}

export async function cacheDelete(key: string) {
  if (!isCacheEnabled()) {
    return
  }

  await getCacheAdapter().delete(key)
}

export async function cacheDeleteByPrefix(prefix: string) {
  if (!isCacheEnabled()) {
    return
  }

  await getCacheAdapter().deleteByPrefix(prefix)
}

export async function cacheMget<T>(keys: string[]) {
  if (!isCacheEnabled()) {
    return keys.map(() => null as T | null)
  }

  return getCacheAdapter().mget<T>(keys)
}

export async function cacheMset<T>(entries: Array<{ key: string; value: T; ttlSeconds?: number }>) {
  if (!isCacheEnabled()) {
    return
  }

  await getCacheAdapter().mset(entries)
}

export async function cacheIncrement(
  key: string,
  options: { ttlSeconds: number },
) {
  if (!isCacheEnabled()) {
    return null
  }

  return getCacheAdapter().increment(key, options)
}

export async function loadThroughCache<T>(
  key: string,
  ttlSeconds: number,
  loader: () => Promise<T>,
  options?: {
    metric?: string
  },
) {
  if (isCacheDegraded()) {
    incrementCounter('cache.bypass.degraded')
    if (options?.metric) {
      incrementCounter(`cache.bypass.${options.metric}`)
    }
    return loader()
  }

  const cached = await cacheGet<T>(key)
  if (cached !== null) {
    if (options?.metric) {
      incrementCounter(`cache.hit.${options.metric}`)
    }
    return cached
  }

  if (options?.metric) {
    incrementCounter(`cache.miss.${options.metric}`)
  }

  const value = await loader()
  await cacheSet(key, value, ttlSeconds)
  return value
}
