import { NextRequest, NextResponse } from 'next/server'
import { getVkClientId, getVkWebRedirectUri } from '@/lib/server/auth/env'
import {
  buildVkAuthorizeUrl,
  createVkCodeChallenge,
  generateVkCodeVerifier,
  generateVkState,
  normalizeReturnTo,
  setVkWebFlowState,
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
  const clientId = getVkClientId()
  const redirectUri = getVkWebRedirectUri(new URL(request.url).origin)
  const returnTo = normalizeReturnTo(request.nextUrl.searchParams.get('next'))

  if (!clientId || !redirectUri) {
    return NextResponse.redirect(buildAppRedirect(request, returnTo, 'social_not_configured'), {
      headers: NO_STORE_HEADERS,
    })
  }

  try {
    const codeVerifier = generateVkCodeVerifier()
    const state = generateVkState()

    await setVkWebFlowState({
      codeVerifier,
      redirectUri,
      returnTo,
      state,
    })

    return NextResponse.redirect(buildVkAuthorizeUrl({
      clientId,
      codeChallenge: createVkCodeChallenge(codeVerifier),
      redirectUri,
      state,
    }), {
      headers: NO_STORE_HEADERS,
    })
  } catch (error) {
    if (!(error instanceof VkAuthError)) {
      console.error('VK auth start error:', error)
    }

    return NextResponse.redirect(buildAppRedirect(request, returnTo, 'social_login_failed'), {
      headers: NO_STORE_HEADERS,
    })
  }
}
