import { createHash, createHmac } from 'node:crypto'
import { put } from '@vercel/blob'
import {
  readBooleanEnv,
  readEnv,
  readFirstEnv,
  requireFirstEnv,
  resolveProvider,
} from '@/lib/server/env'

export type StorageProvider = 'vercel-blob' | 's3-compatible'
export type StorageScope = 'posts' | 'avatars' | 'banners'

type UploadPublicFileInput = {
  pathname: string
  file: File
}

type UploadedFile = {
  url: string
}

type StorageAdapter = {
  provider: StorageProvider
  uploadPublicFile: (input: UploadPublicFileInput) => Promise<UploadedFile>
}

class VercelBlobStorageAdapter implements StorageAdapter {
  provider: StorageProvider = 'vercel-blob'

  async uploadPublicFile({ pathname, file }: UploadPublicFileInput) {
    const token = readEnv('BLOB_READ_WRITE_TOKEN')
    const blob = await put(pathname, file, token
      ? {
          access: 'public',
          token,
        }
      : {
          access: 'public',
        })

    return { url: blob.url }
  }
}

type S3CompatibleConfig = {
  bucket: string
  region: string
  endpoint: URL
  publicBaseUrl: string
  accessKeyId: string
  secretAccessKey: string
  sessionToken?: string
  forcePathStyle: boolean
}

class S3CompatibleStorageAdapter implements StorageAdapter {
  provider: StorageProvider = 's3-compatible'
  private config: S3CompatibleConfig

  constructor(config: S3CompatibleConfig) {
    this.config = config
  }

  async uploadPublicFile({ pathname, file }: UploadPublicFileInput) {
    const normalizedPath = normalizeStoragePath(pathname)
    const contentType = file.type || 'application/octet-stream'
    const body = Buffer.from(await file.arrayBuffer())
    const payloadHash = sha256Hex(body)
    const now = new Date()
    const amzDate = formatAmzDate(now)
    const dateStamp = amzDate.slice(0, 8)
    const requestUrl = this.buildUploadUrl(normalizedPath)
    const host = requestUrl.host
    const canonicalUri = encodeCanonicalUri(requestUrl.pathname)
    const credentialScope = `${dateStamp}/${this.config.region}/s3/aws4_request`
    const signedHeaderNames = ['content-type', 'host', 'x-amz-content-sha256', 'x-amz-date']
    const headers = new Headers({
      'content-type': contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    })

    if (this.config.sessionToken) {
      headers.set('x-amz-security-token', this.config.sessionToken)
      signedHeaderNames.push('x-amz-security-token')
    }

    const canonicalHeaders = signedHeaderNames
      .map((name) => {
        if (name === 'host') {
          return `host:${host}\n`
        }

        return `${name}:${normalizeHeaderValue(headers.get(name))}\n`
      })
      .join('')
    const signedHeaders = signedHeaderNames.join(';')
    const canonicalRequest = [
      'PUT',
      canonicalUri,
      buildCanonicalQueryString(requestUrl),
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n')
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join('\n')
    const signature = hmacHex(
      getS3SigningKey(this.config.secretAccessKey, dateStamp, this.config.region),
      stringToSign,
    )

    headers.set(
      'authorization',
      [
        `AWS4-HMAC-SHA256 Credential=${this.config.accessKeyId}/${credentialScope}`,
        `SignedHeaders=${signedHeaders}`,
        `Signature=${signature}`,
      ].join(', '),
    )

    const response = await fetch(requestUrl, {
      method: 'PUT',
      headers,
      body,
      cache: 'no-store',
    })

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '')
      throw new Error(
        `S3-compatible upload failed (${response.status} ${response.statusText})${errorBody ? `: ${errorBody.slice(0, 500)}` : ''}`,
      )
    }

    return {
      url: joinUrlPath(this.config.publicBaseUrl, normalizedPath),
    }
  }

  private buildUploadUrl(pathname: string) {
    const endpoint = new URL(this.config.endpoint.toString())
    if (this.config.forcePathStyle) {
      endpoint.pathname = joinPathSegments(endpoint.pathname, this.config.bucket, pathname)
      return endpoint
    }

    endpoint.hostname = `${this.config.bucket}.${endpoint.hostname}`
    endpoint.pathname = joinPathSegments(endpoint.pathname, pathname)
    return endpoint
  }
}

let storageAdapter: StorageAdapter | null = null

function sanitizeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '-')
}

function normalizeStoragePath(pathname: string) {
  return pathname.replace(/^\/+/, '')
}

function joinPathSegments(basePath: string, ...parts: string[]) {
  const segments = [basePath, ...parts]
    .flatMap((part) => part.split('/'))
    .map((part) => part.trim())
    .filter(Boolean)

  return `/${segments.join('/')}`
}

function joinUrlPath(baseUrl: string, pathname: string) {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  return new URL(normalizeStoragePath(pathname), normalizedBase).toString()
}

function normalizeHeaderValue(value: string | null) {
  return (value ?? '').trim().replace(/\s+/g, ' ')
}

function encodeCanonicalUri(pathname: string) {
  return pathname
    .split('/')
    .map((segment) => encodeURIComponent(segment).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`))
    .join('/')
}

function buildCanonicalQueryString(url: URL) {
  return [...url.searchParams.entries()]
    .sort(([leftKey, leftValue], [rightKey, rightValue]) => {
      if (leftKey === rightKey) {
        return leftValue.localeCompare(rightValue)
      }

      return leftKey.localeCompare(rightKey)
    })
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&')
}

function sha256Hex(value: string | Buffer) {
  return createHash('sha256').update(value).digest('hex')
}

function hmac(key: Buffer | string, value: string) {
  return createHmac('sha256', key).update(value).digest()
}

function hmacHex(key: Buffer | string, value: string) {
  return createHmac('sha256', key).update(value).digest('hex')
}

function getS3SigningKey(secretAccessKey: string, dateStamp: string, region: string) {
  const dateKey = hmac(`AWS4${secretAccessKey}`, dateStamp)
  const regionKey = hmac(dateKey, region)
  const serviceKey = hmac(regionKey, 's3')
  return hmac(serviceKey, 'aws4_request')
}

function formatAmzDate(date: Date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

function normalizeEndpoint(endpoint: string, options?: { stripPath?: boolean }) {
  const normalized = /^https?:\/\//i.test(endpoint)
    ? new URL(endpoint)
    : new URL(`https://${endpoint}`)

  normalized.search = ''
  normalized.hash = ''

  if (options?.stripPath) {
    normalized.pathname = '/'
  }

  return normalized
}

function buildBaseUrlFromEndpoint({
  endpoint,
  bucket,
  forcePathStyle,
}: {
  endpoint: URL
  bucket?: string
  forcePathStyle: boolean
}) {
  const normalized = new URL(endpoint.toString())

  if (forcePathStyle) {
    if (!bucket) {
      throw new Error('STORAGE_PUBLIC_BUCKET is required when STORAGE_PUBLIC_FORCE_PATH_STYLE=true')
    }

    normalized.pathname = joinPathSegments(normalized.pathname, bucket)
    return normalized.toString()
  }

  if (bucket) {
    normalized.hostname = `${bucket}.${normalized.hostname}`
  }

  normalized.pathname = joinPathSegments(normalized.pathname)
  return normalized.toString()
}

function resolvePublicBaseUrl({
  bucket,
  endpoint,
  forcePathStyle,
}: {
  bucket: string
  endpoint: URL
  forcePathStyle: boolean
}) {
  const explicitBaseUrl = readFirstEnv(['STORAGE_PUBLIC_BASE_URL'])
  if (explicitBaseUrl) {
    return explicitBaseUrl
  }

  const publicEndpoint = readFirstEnv(['STORAGE_PUBLIC_ENDPOINT'])
  if (publicEndpoint) {
    const publicBucket = readFirstEnv(['STORAGE_PUBLIC_BUCKET']) ?? bucket
    const publicForcePathStyle = readBooleanEnv('STORAGE_PUBLIC_FORCE_PATH_STYLE', forcePathStyle)

    return buildBaseUrlFromEndpoint({
      endpoint: normalizeEndpoint(publicEndpoint),
      bucket: publicBucket,
      forcePathStyle: publicForcePathStyle,
    })
  }

  return buildBaseUrlFromEndpoint({
    endpoint,
    bucket,
    forcePathStyle,
  })
}

function getS3CompatibleConfig(): S3CompatibleConfig {
  const bucket = requireFirstEnv(
    ['STORAGE_BUCKET', 'S3_BUCKET_NAME'],
    'STORAGE_BUCKET is required when STORAGE_PROVIDER=s3-compatible',
  )
  const endpoint = normalizeEndpoint(requireFirstEnv(
    ['STORAGE_ENDPOINT', 'S3_ENDPOINT'],
    'STORAGE_ENDPOINT is required when STORAGE_PROVIDER=s3-compatible',
  ), { stripPath: true })
  const accessKeyId = requireFirstEnv(
    ['STORAGE_ACCESS_KEY_ID', 'AWS_ACCESS_KEY_ID'],
    'STORAGE_ACCESS_KEY_ID is required when STORAGE_PROVIDER=s3-compatible',
  )
  const secretAccessKey = requireFirstEnv(
    ['STORAGE_SECRET_ACCESS_KEY', 'AWS_SECRET_ACCESS_KEY'],
    'STORAGE_SECRET_ACCESS_KEY is required when STORAGE_PROVIDER=s3-compatible',
  )

  const forcePathStyle = readBooleanEnv('STORAGE_FORCE_PATH_STYLE', true)

  return {
    bucket,
    endpoint,
    publicBaseUrl: resolvePublicBaseUrl({
      bucket,
      endpoint,
      forcePathStyle,
    }),
    accessKeyId,
    secretAccessKey,
    sessionToken: readFirstEnv(['STORAGE_SESSION_TOKEN', 'AWS_SESSION_TOKEN']),
    region: readFirstEnv(['STORAGE_REGION', 'AWS_REGION']) ?? 'auto',
    forcePathStyle,
  }
}

export function getStorageAdapter() {
  if (storageAdapter) {
    return storageAdapter
  }

  const provider = resolveProvider(
    'STORAGE_PROVIDER',
    ['vercel-blob', 's3-compatible'] as const,
    'vercel-blob',
  )

  switch (provider) {
    case 'vercel-blob':
      storageAdapter = new VercelBlobStorageAdapter()
      return storageAdapter
    case 's3-compatible':
      storageAdapter = new S3CompatibleStorageAdapter(getS3CompatibleConfig())
      return storageAdapter
    default:
      throw new Error(`Unsupported STORAGE_PROVIDER: ${provider}`)
  }
}

export async function uploadUserScopedFile({
  scope,
  userId,
  file,
}: {
  scope: StorageScope
  userId: string
  file: File
}) {
  const safeName = sanitizeFileName(file.name)
  return getStorageAdapter().uploadPublicFile({
    pathname: `${scope}/${userId}/${Date.now()}-${safeName}`,
    file,
  })
}
