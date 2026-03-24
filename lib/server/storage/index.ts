import { put } from '@vercel/blob'
import { readEnv, resolveProvider } from '@/lib/server/env'

export type StorageProvider = 'vercel-blob'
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

let storageAdapter: StorageAdapter | null = null

function sanitizeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '-')
}

export function getStorageAdapter() {
  if (storageAdapter) {
    return storageAdapter
  }

  const provider = resolveProvider('STORAGE_PROVIDER', ['vercel-blob'] as const, 'vercel-blob')

  switch (provider) {
    case 'vercel-blob':
      storageAdapter = new VercelBlobStorageAdapter()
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
