import { NextRequest, NextResponse } from 'next/server'
import { setSession } from '@/lib/auth'
import { ensureOAuthUser } from '@/lib/server/auth/oauth-users'
import {
  clearVkWebFlowState,
  createVkSession,
  normalizeReturnTo,
  readVkWebFlowState,
  resolveVkIdentityFromCode,
  VkAuthError,
} from '@/lib/server/auth/vk'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0, must-revalidate' }

function buildAppRedirect(request: NextRequest, returnTo: string, authError?: string) {
  const url = new URL(returnTo, request.url)

  if (authError) {
    url.searchParams.set('authError', authError)
  }

  return url
}

export async function GET(request: NextRequest) {
  const flowState = await readVkWebFlowState()
  await clearVkWebFlowState()

  const returnTo = normalizeReturnTo(flowState?.returnTo)
  const authError = request.nextUrl.searchParams.get('error')
  const code = request.nextUrl.searchParams.get('code')
  const deviceId = request.nextUrl.searchParams.get('device_id')
  const state = request.nextUrl.searchParams.get('state')

  if (authError || !flowState || !code || !deviceId || !state || state !== flowState.state) {
    return NextResponse.redirect(buildAppRedirect(request, returnTo, 'social_login_failed'), {
      headers: NO_STORE_HEADERS,
    })
  }

  try {
    const identity = await resolveVkIdentityFromCode({
      code,
      codeVerifier: flowState.codeVerifier,
      deviceId,
      redirectUri: flowState.redirectUri,
      state,
    })

    await createVkSession(identity, {
      ensureOAuthUser,
      setSession,
    })

    return NextResponse.redirect(buildAppRedirect(request, returnTo), {
      headers: NO_STORE_HEADERS,
    })
  } catch (error) {
    if (!(error instanceof VkAuthError)) {
      console.error('VK auth callback error:', error)
    }

    return NextResponse.redirect(buildAppRedirect(request, returnTo, 'social_login_failed'), {
      headers: NO_STORE_HEADERS,
    })
  }
}
