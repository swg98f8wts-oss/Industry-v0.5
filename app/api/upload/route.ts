import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { type StorageScope, uploadUserScopedFile } from '@/lib/server/storage'

const STORAGE_SCOPES: StorageScope[] = ['posts', 'avatars', 'banners']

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
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json({ error: 'Invalid file type. Only JPEG, PNG, GIF, and WebP are allowed.' }, { status: 400 })
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: 'File too large. Max 5MB.' }, { status: 400 })
    }

    const uploadedFile = await uploadUserScopedFile({
      scope: safeScope,
      userId: session.userId,
      file,
    })

    return NextResponse.json({ url: uploadedFile.url })
  } catch (error) {
    console.error('Upload error:', error)
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 })
  }
}
