import { resolveProvider } from '@/lib/server/env'

export type CacheProvider = 'noop'

export type CacheAdapter = {
  provider: CacheProvider
  get: <T>(key: string) => Promise<T | null>
  set: <T>(key: string, value: T, options?: { ttlSeconds?: number }) => Promise<void>
  delete: (key: string) => Promise<void>
}

class NoopCacheAdapter implements CacheAdapter {
  provider: CacheProvider = 'noop'

  async get<T>(_key: string) {
    return null as T | null
  }

  async set<T>(_key: string, _value: T, _options?: { ttlSeconds?: number }) {}

  async delete(_key: string) {}
}

let cacheAdapter: CacheAdapter | null = null

export function getCacheAdapter() {
  if (cacheAdapter) {
    return cacheAdapter
  }

  const provider = resolveProvider('CACHE_PROVIDER', ['noop'] as const, 'noop')

  switch (provider) {
    case 'noop':
      cacheAdapter = new NoopCacheAdapter()
      return cacheAdapter
    default:
      throw new Error(`Unsupported CACHE_PROVIDER: ${provider}`)
  }
}
