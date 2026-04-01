import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { type StorageScope, uploadUserScopedFile } from '@/lib/server/storage'

const STORAGE_SCOPES: StorageScope[] = ['posts', 'avatars', 'banners']
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime'])

export async function POST(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const formData = await request.formData()
    const file = formData.get('file') as File
    const scope = formData.get('scope')
    const safeScope: StorageScope = typeof scope === 'string' && STORAGE_SCOPES.includes(scope as StorageScope)
      ? (scope as StorageScope)
      : 'posts'

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    // Validate file type
    const isImage = IMAGE_TYPES.has(file.type)
    const isVideo = VIDEO_TYPES.has(file.type)
    if (!isImage && !isVideo) {
      return NextResponse.json({ error: 'Invalid file type. Only supported images and videos are allowed.' }, { status: 400 })
    }

    const maxBytes = isVideo ? 25 * 1024 * 1024 : 5 * 1024 * 1024
    if (file.size > maxBytes) {
      return NextResponse.json({ error: isVideo ? 'Video too large. Max 25MB.' : 'File too large. Max 5MB.' }, { status: 400 })
    }

    const uploadedFile = await uploadUserScopedFile({
      scope: safeScope,
      userId: session.userId,
      file,
    })

    return NextResponse.json({
      url: uploadedFile.url,
      mediaType: isVideo ? 'video' : 'image',
    })
  } catch (error) {
    console.error('Upload error:', error)
    if (
      error instanceof Error &&
      (error.message.includes('STORAGE_') || error.message.includes('Unsupported STORAGE_PROVIDER'))
    ) {
      return NextResponse.json({ error: 'Storage is not configured correctly' }, { status: 503 })
    }

    return NextResponse.json({ error: 'Upload failed' }, { status: 500 })
  }
}
