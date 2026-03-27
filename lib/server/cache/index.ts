import Redis from 'ioredis'
import {
  readBooleanEnv,
  readEnv,
  readIntegerEnv,
  requireFirstEnv,
  resolveProvider,
} from '@/lib/server/env'
import { incrementCounter } from '@/lib/server/observability/store'

export type CacheProvider = 'noop' | 'redis'

export type CacheAdapter = {
  provider: CacheProvider
  get: <T>(key: string) => Promise<T | null>
  mget: <T>(keys: string[]) => Promise<Array<T | null>>
  set: <T>(key: string, value: T, options?: { ttlSeconds?: number }) => Promise<void>
  mset: <T>(entries: Array<{ key: string; value: T; ttlSeconds?: number }>) => Promise<void>
  delete: (key: string) => Promise<void>
  deleteByPrefix: (prefix: string) => Promise<void>
  increment: (
    key: string,
    options: { ttlSeconds: number },
  ) => Promise<{ value: number; ttlSeconds: number | null } | null>
}

class NoopCacheAdapter implements CacheAdapter {
  provider: CacheProvider = 'noop'

  async get<T>(_key: string) {
    return null as T | null
  }

  async mget<T>(keys: string[]) {
    return keys.map(() => null as T | null)
  }

  async set<T>(_key: string, _value: T, _options?: { ttlSeconds?: number }) {}

  async mset<T>(_entries: Array<{ key: string; value: T; ttlSeconds?: number }>) {}

  async delete(_key: string) {}

  async deleteByPrefix(_prefix: string) {}

  async increment(
    _key: string,
    _options: { ttlSeconds: number },
  ) {
    return null
  }
}

const globalForRedis = globalThis as typeof globalThis & {
  __industryRedis?: Redis
  __industryRedisUnavailableUntil?: number
  __industryRedisUnavailableReason?: string
}

export function isRedisCacheTemporarilyUnavailable() {
  return (globalForRedis.__industryRedisUnavailableUntil ?? 0) > Date.now()
}

function resetSharedRedisClient() {
  if (!globalForRedis.__industryRedis) {
    return
  }

  try {
    globalForRedis.__industryRedis.disconnect(false)
  } catch {
    // Ignore disconnect failures: the goal is to drop the stale client reference.
  }

  delete globalForRedis.__industryRedis
}

function getRedisConnectTimeoutMs() {
  return readIntegerEnv('REDIS_CONNECT_TIMEOUT_MS', 2_000) ?? 2_000
}

function getRedisCommandTimeoutMs() {
  return readIntegerEnv('REDIS_COMMAND_TIMEOUT_MS', 2_000) ?? 2_000
}

function getRedisUnavailableCooldownMs() {
  return readIntegerEnv('REDIS_UNAVAILABLE_COOLDOWN_MS', 30_000) ?? 30_000
}

function formatRedisError(error: unknown) {
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`
  }

  return String(error)
}

function shouldTripRedisCircuit(error: unknown) {
  const message = formatRedisError(error)

  return [
    'ETIMEDOUT',
    'ECONNRESET',
    'ECONNREFUSED',
    'ENOTFOUND',
    'EHOSTUNREACH',
    'Connection is closed',
    'Connection is in connecting status',
    'Ready check failed',
    'Command timed out',
  ].some((token) => message.includes(token))
}

function shouldLogRedisOperationError(error: unknown) {
  return !formatRedisError(error).includes('temporarily unavailable')
}

class RedisCacheAdapter implements CacheAdapter {
  provider: CacheProvider = 'redis'
  private connectPromise: Promise<void> | null = null
  private readonly keyPrefix: string

  constructor() {
    this.keyPrefix = readEnv('REDIS_KEY_PREFIX') ?? 'industry:'
  }

  private getClient() {
    return getSharedRedisClient()
  }

  private withKey(key: string) {
    return `${this.keyPrefix}${key}`
  }

  private isUnavailable() {
    return (globalForRedis.__industryRedisUnavailableUntil ?? 0) > Date.now()
  }

  private markUnavailable(error: unknown) {
    if (!shouldTripRedisCircuit(error)) {
      return
    }

    const reason = formatRedisError(error)
    const nextUnavailableUntil = Date.now() + getRedisUnavailableCooldownMs()
    const previousUnavailableUntil = globalForRedis.__industryRedisUnavailableUntil ?? 0

    globalForRedis.__industryRedisUnavailableUntil = nextUnavailableUntil

    if (
      previousUnavailableUntil <= Date.now()
      || globalForRedis.__industryRedisUnavailableReason !== reason
    ) {
      globalForRedis.__industryRedisUnavailableReason = reason
      incrementCounter('redis.unavailable')
      console.error('Redis cache temporarily unavailable, bypassing cache:', reason)
    }

    resetSharedRedisClient()
    this.connectPromise = null
  }

  private async ensureConnected() {
    const currentClient = this.getClient()

    if (currentClient.status === 'ready' || currentClient.status === 'connect') {
      return currentClient
    }

    if (this.isUnavailable()) {
      incrementCounter('redis.bypass.unavailable')
      throw new Error('Redis cache is temporarily unavailable')
    }

    if (!this.connectPromise) {
      this.connectPromise = this.getClient().connect()
        .then(() => {
          globalForRedis.__industryRedisUnavailableUntil = 0
          globalForRedis.__industryRedisUnavailableReason = undefined
        })
        .catch((error) => {
          this.markUnavailable(error)
          throw error
        })
    }

    await this.connectPromise
    return this.getClient()
  }

  async get<T>(key: string) {
    try {
      const client = await this.ensureConnected()
      const raw = await client.get(this.withKey(key))
      if (!raw) {
        return null
      }

      return JSON.parse(raw) as T
    } catch (error) {
      this.markUnavailable(error)
      incrementCounter('redis.command.error')
      if (shouldLogRedisOperationError(error)) {
        console.error('Redis cache get error:', error)
      }
      return null
    }
  }

  async mget<T>(keys: string[]) {
    if (keys.length === 0) {
      return []
    }

    try {
      const client = await this.ensureConnected()
      const values = await client.mget(keys.map((key) => this.withKey(key)))
      return values.map((raw) => {
        if (!raw) {
          return null
        }

        try {
          return JSON.parse(raw) as T
        } catch (error) {
          console.error('Redis cache mget parse error:', error)
          return null
        }
      })
    } catch (error) {
      this.markUnavailable(error)
      incrementCounter('redis.command.error')
      if (shouldLogRedisOperationError(error)) {
        console.error('Redis cache mget error:', error)
      }
      return keys.map(() => null as T | null)
    }
  }

  async set<T>(key: string, value: T, options?: { ttlSeconds?: number }) {
    try {
      const client = await this.ensureConnected()
      const cacheKey = this.withKey(key)
      const serialized = JSON.stringify(value)

      if (options?.ttlSeconds && options.ttlSeconds > 0) {
        await client.set(cacheKey, serialized, 'EX', options.ttlSeconds)
        return
      }

      await client.set(cacheKey, serialized)
    } catch (error) {
      this.markUnavailable(error)
      incrementCounter('redis.command.error')
      if (shouldLogRedisOperationError(error)) {
        console.error('Redis cache set error:', error)
      }
    }
  }

  async mset<T>(entries: Array<{ key: string; value: T; ttlSeconds?: number }>) {
    if (entries.length === 0) {
      return
    }

    try {
      const client = await this.ensureConnected()
      const pipeline = client.pipeline()

      for (const entry of entries) {
        const cacheKey = this.withKey(entry.key)
        const serialized = JSON.stringify(entry.value)
        if (entry.ttlSeconds && entry.ttlSeconds > 0) {
          pipeline.set(cacheKey, serialized, 'EX', entry.ttlSeconds)
        } else {
          pipeline.set(cacheKey, serialized)
        }
      }

      await pipeline.exec()
    } catch (error) {
      this.markUnavailable(error)
      incrementCounter('redis.command.error')
      if (shouldLogRedisOperationError(error)) {
        console.error('Redis cache mset error:', error)
      }
    }
  }

  async delete(key: string) {
    try {
      const client = await this.ensureConnected()
      await client.del(this.withKey(key))
    } catch (error) {
      this.markUnavailable(error)
      incrementCounter('redis.command.error')
      if (shouldLogRedisOperationError(error)) {
        console.error('Redis cache delete error:', error)
      }
    }
  }

  async deleteByPrefix(prefix: string) {
    try {
      const client = await this.ensureConnected()

      let cursor = '0'
      const pattern = `${this.withKey(prefix)}*`

      do {
        const [nextCursor, keys] = await client.scan(cursor, 'MATCH', pattern, 'COUNT', 100)
        cursor = nextCursor

        if (keys.length > 0) {
          await client.del(...keys)
        }
      } while (cursor !== '0')
    } catch (error) {
      this.markUnavailable(error)
      incrementCounter('redis.command.error')
      if (shouldLogRedisOperationError(error)) {
        console.error('Redis cache deleteByPrefix error:', error)
      }
    }
  }

  async increment(
    key: string,
    options: { ttlSeconds: number },
  ) {
    try {
      const client = await this.ensureConnected()
      const cacheKey = this.withKey(key)
      const value = await client.incr(cacheKey)
      let ttlSeconds = await client.ttl(cacheKey)

      if (ttlSeconds < 0) {
        await client.expire(cacheKey, options.ttlSeconds)
        ttlSeconds = options.ttlSeconds
      }

      return {
        value,
        ttlSeconds: ttlSeconds >= 0 ? ttlSeconds : null,
      }
    } catch (error) {
      this.markUnavailable(error)
      incrementCounter('redis.command.error')
      if (shouldLogRedisOperationError(error)) {
        console.error('Redis cache increment error:', error)
      }
      return null
    }
  }
}

function createRedisClient() {
  const redisUrl = readEnv('REDIS_URL')
  const password = readEnv('REDIS_PASSWORD')
  const db = readIntegerEnv('REDIS_DB')

  if (redisUrl) {
    const client = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      enableOfflineQueue: false,
      connectTimeout: getRedisConnectTimeoutMs(),
      commandTimeout: getRedisCommandTimeoutMs(),
      password: password ?? undefined,
      db,
      retryStrategy: () => null,
    })

    client.on('error', (error) => {
      if (shouldTripRedisCircuit(error)) {
        globalForRedis.__industryRedisUnavailableUntil = Date.now() + getRedisUnavailableCooldownMs()
        resetSharedRedisClient()
      }
    })

    return client
  }

  const rawHost = requireFirstEnv(['REDIS_HOST'], 'Missing REDIS_HOST for Redis cache adapter')
  const [host, embeddedPort] = rawHost.includes(':')
    ? rawHost.split(':', 2)
    : [rawHost, undefined]
  const parsedEmbeddedPort = embeddedPort ? Number.parseInt(embeddedPort, 10) : undefined
  const port = readIntegerEnv(
    'REDIS_PORT',
    parsedEmbeddedPort !== undefined && Number.isFinite(parsedEmbeddedPort) ? parsedEmbeddedPort : 6379,
  )
  const tlsEnabled = readBooleanEnv('REDIS_TLS', false)

  const client = new Redis({
    host,
    port,
    password: password ?? undefined,
    db,
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableReadyCheck: true,
    enableOfflineQueue: false,
    connectTimeout: getRedisConnectTimeoutMs(),
    commandTimeout: getRedisCommandTimeoutMs(),
    tls: tlsEnabled ? {} : undefined,
    retryStrategy: () => null,
  })

  client.on('error', (error) => {
    if (shouldTripRedisCircuit(error)) {
      globalForRedis.__industryRedisUnavailableUntil = Date.now() + getRedisUnavailableCooldownMs()
      resetSharedRedisClient()
    }
  })

  return client
}

function getSharedRedisClient() {
  if (!globalForRedis.__industryRedis) {
    globalForRedis.__industryRedis = createRedisClient()
  }

  return globalForRedis.__industryRedis
}

let cacheAdapter: CacheAdapter | null = null

export function getCacheAdapter() {
  if (cacheAdapter) {
    return cacheAdapter
  }

  const provider = resolveProvider('CACHE_PROVIDER', ['noop', 'redis'] as const, 'noop')

  switch (provider) {
    case 'noop':
      cacheAdapter = new NoopCacheAdapter()
      return cacheAdapter
    case 'redis':
      try {
        cacheAdapter = new RedisCacheAdapter()
        return cacheAdapter
      } catch (error) {
        console.error('Redis cache adapter init error, falling back to noop cache:', error)
        cacheAdapter = new NoopCacheAdapter()
        return cacheAdapter
      }
    default:
      throw new Error(`Unsupported CACHE_PROVIDER: ${provider}`)
  }
}
