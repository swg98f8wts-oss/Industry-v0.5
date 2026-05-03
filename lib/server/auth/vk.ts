import crypto from 'node:crypto'
import { cookies } from 'next/headers'
import { getAuthSecret, getAuthUrl, getVkClientId } from './env'

const VK_ID_DOMAIN = 'id.vk.ru'
const VK_AUTHORIZE_PATH = '/authorize'
const VK_TOKEN_PATH = '/oauth2/auth'
const VK_PUBLIC_INFO_PATH = '/oauth2/public_info'
const VK_USER_INFO_PATH = '/oauth2/user_info'
const VK_WEB_FLOW_COOKIE = 'vk_oauth_flow'
const VK_WEB_FLOW_TTL_SECONDS = 60 * 10
const VK_CODE_CHALLENGE_METHOD = 's256'

type OAuthProfile = Record<string, unknown>
type OAuthUser = {
  email?: string | null
  name?: string | null
}

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

type VkTokenResponse = {
  access_token?: string
  expires_in?: number
  id_token?: string
  refresh_token?: string
  scope?: string
  state?: string
  token_type?: string
  user_id?: number | string
}

type VkUserResponse = {
  user?: {
    avatar?: string
    email?: string
    first_name?: string
    last_name?: string
    phone?: string
    user_id?: string | number
  }
}

type VkErrorResponse = {
  error?: string
  error_description?: string
  state?: string
}

type VkWebFlowState = {
  codeVerifier: string
  exp: number
  redirectUri: string
  returnTo: string
  state: string
}

export type VkIdentity = {
  avatar?: string
  email?: string
  firstName?: string
  lastName?: string
  phone?: string
  userId: string
}

export class VkAuthError extends Error {
  code: string
  status: number

  constructor(code: string, message: string, status = 401) {
    super(message)
    this.name = 'VkAuthError'
    this.code = code
    this.status = status
  }
}

function shouldUseSecureCookies() {
  if (process.env.NODE_ENV === 'production') {
    return true
  }

  const authUrl = getAuthUrl()
  const isLocalHost = authUrl.length === 0 || /localhost|127\.0\.0\.1/.test(authUrl)
  return !isLocalHost
}

function signPayload(payload: string, secret: string) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url')
}

function pickString(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

function pickIdentifier(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value)
  }

  return pickString(value)
}

function extractVkErrorMessage(value: unknown) {
  if (!value || typeof value !== 'object') {
    return undefined
  }

  const errorDescription = 'error_description' in value ? pickString(value.error_description) : undefined
  const error = 'error' in value ? pickString(value.error) : undefined

  return errorDescription ?? error
}

function isVkErrorResponse(value: unknown): value is VkErrorResponse {
  if (!value || typeof value !== 'object') {
    return false
  }

  const error = 'error' in value ? value.error : undefined
  return typeof error === 'string' && error.length > 0
}

function buildVkApiUrl(pathname: string, params: Record<string, string | undefined>) {
  const url = new URL(`https://${VK_ID_DOMAIN}${pathname}`)

  for (const [key, value] of Object.entries(params)) {
    if (value) {
      url.searchParams.set(key, value)
    }
  }

  return url
}

async function parseVkResponse<T extends object>(
  response: Response,
  input: {
    fallbackCode: string
    fallbackMessage: string
    fallbackStatus?: number
  },
) {
  const data = await response.json().catch(() => null)

  if (!response.ok || isVkErrorResponse(data)) {
    throw new VkAuthError(
      input.fallbackCode,
      extractVkErrorMessage(data) ?? input.fallbackMessage,
      response.ok ? (input.fallbackStatus ?? 401) : response.status,
    )
  }

  if (!data || typeof data !== 'object') {
    throw new VkAuthError(
      input.fallbackCode,
      input.fallbackMessage,
      input.fallbackStatus ?? 401,
    )
  }

  return data as T
}

function buildSignedStateValue(value: VkWebFlowState, secret: string) {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${payload}.${signPayload(payload, secret)}`
}

function parseSignedStateValue(value: string | undefined, secret: string) {
  if (!value) {
    return null
  }

  const [payload, signature, ...rest] = value.split('.')
  if (!payload || !signature || rest.length > 0) {
    return null
  }

  const expected = signPayload(payload, secret)
  const signatureBuffer = Buffer.from(signature)
  const expectedBuffer = Buffer.from(expected)

  if (signatureBuffer.length !== expectedBuffer.length) {
    return null
  }

  if (!crypto.timingSafeEqual(signatureBuffer, expectedBuffer)) {
    return null
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Partial<VkWebFlowState>
    if (
      typeof parsed.codeVerifier !== 'string'
      || typeof parsed.redirectUri !== 'string'
      || typeof parsed.returnTo !== 'string'
      || typeof parsed.state !== 'string'
      || typeof parsed.exp !== 'number'
      || parsed.exp <= Date.now()
    ) {
      return null
    }

    return {
      codeVerifier: parsed.codeVerifier,
      exp: parsed.exp,
      redirectUri: parsed.redirectUri,
      returnTo: parsed.returnTo,
      state: parsed.state,
    } satisfies VkWebFlowState
  } catch {
    return null
  }
}

function buildVkDisplayName(identity: VkIdentity) {
  const fullName = [identity.firstName, identity.lastName].filter(Boolean).join(' ').trim()
  return fullName || undefined
}

function normalizeOptionalEmail(value: unknown) {
  const email = pickString(value)
  return email ? email.trim().toLowerCase() : undefined
}

function normalizeVkIdentity(
  profile: VkUserResponse['user'],
  fallbackUserId: string,
) {
  const userId = pickIdentifier(profile?.user_id) ?? fallbackUserId
  if (!userId) {
    throw new VkAuthError('VK_USER_ID_MISSING', 'VK user identifier is missing.', 401)
  }

  return {
    avatar: pickString(profile?.avatar),
    email: normalizeOptionalEmail(profile?.email),
    firstName: pickString(profile?.first_name),
    lastName: pickString(profile?.last_name),
    phone: pickString(profile?.phone),
    userId,
  } satisfies VkIdentity
}

export function normalizeReturnTo(value: string | null | undefined) {
  if (!value || !value.startsWith('/') || value.startsWith('//')) {
    return '/'
  }

  return value
}

export function generateVkState() {
  return crypto.randomBytes(32).toString('base64url')
}

export function generateVkCodeVerifier() {
  return crypto.randomBytes(48).toString('base64url')
}

export function createVkCodeChallenge(codeVerifier: string) {
  return crypto.createHash('sha256').update(codeVerifier).digest('base64url')
}

export function buildVkAuthorizeUrl(input: {
  clientId: string
  codeChallenge: string
  redirectUri: string
  scope?: string
  state: string
}) {
  return buildVkApiUrl(VK_AUTHORIZE_PATH, {
    app_id: input.clientId,
    client_id: input.clientId,
    code_challenge: input.codeChallenge,
    code_challenge_method: VK_CODE_CHALLENGE_METHOD,
    redirect_uri: input.redirectUri,
    response_type: 'code',
    scope: input.scope,
    state: input.state,
  }).toString()
}

export async function setVkWebFlowState(input: {
  codeVerifier: string
  redirectUri: string
  returnTo: string
  state: string
}) {
  const secret = getAuthSecret()
  if (!secret) {
    throw new VkAuthError('VK_AUTH_NOT_CONFIGURED', 'VK auth is not configured on the server.', 503)
  }

  const cookieStore = await cookies()
  const exp = Date.now() + VK_WEB_FLOW_TTL_SECONDS * 1000
  cookieStore.set(
    VK_WEB_FLOW_COOKIE,
    buildSignedStateValue({
      codeVerifier: input.codeVerifier,
      exp,
      redirectUri: input.redirectUri,
      returnTo: normalizeReturnTo(input.returnTo),
      state: input.state,
    }, secret),
    {
      httpOnly: true,
      maxAge: VK_WEB_FLOW_TTL_SECONDS,
      path: '/api/auth/vk',
      sameSite: 'lax',
      secure: shouldUseSecureCookies(),
    },
  )
}

export async function readVkWebFlowState() {
  const secret = getAuthSecret()
  if (!secret) {
    return null
  }

  const cookieStore = await cookies()
  return parseSignedStateValue(cookieStore.get(VK_WEB_FLOW_COOKIE)?.value, secret)
}

export async function clearVkWebFlowState() {
  const cookieStore = await cookies()
  cookieStore.set(VK_WEB_FLOW_COOKIE, '', {
    expires: new Date(0),
    maxAge: 0,
    path: '/api/auth/vk',
    sameSite: 'lax',
    secure: shouldUseSecureCookies(),
  })
}

async function exchangeVkAuthorizationCode(
  input: {
    clientId: string
    code: string
    codeVerifier: string
    deviceId: string
    redirectUri: string
    state: string
  },
  fetcher: FetchLike,
) {
  const url = buildVkApiUrl(VK_TOKEN_PATH, {
    client_id: input.clientId,
    code_verifier: input.codeVerifier,
    device_id: input.deviceId,
    grant_type: 'authorization_code',
    redirect_uri: input.redirectUri,
    state: input.state,
  })

  const response = await fetcher(url, {
    body: new URLSearchParams({ code: input.code }),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
    },
    method: 'POST',
  })

  const tokenResponse = await parseVkResponse<VkTokenResponse>(response, {
    fallbackCode: 'VK_CODE_EXCHANGE_FAILED',
    fallbackMessage: 'VK authorization code exchange failed.',
  })

  if (pickString(tokenResponse.state) !== input.state) {
    throw new VkAuthError('VK_STATE_MISMATCH', 'VK auth state is invalid.', 401)
  }

  return tokenResponse
}

async function fetchVkPublicInfo(
  input: {
    clientId: string
    idToken: string
  },
  fetcher: FetchLike,
) {
  const response = await fetcher(buildVkApiUrl(VK_PUBLIC_INFO_PATH, {
    client_id: input.clientId,
  }), {
    body: new URLSearchParams({ id_token: input.idToken }),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
    },
    method: 'POST',
  })

  return parseVkResponse<VkUserResponse>(response, {
    fallbackCode: 'VK_PROFILE_FETCH_FAILED',
    fallbackMessage: 'VK profile lookup failed.',
  })
}

async function fetchVkUserInfo(
  input: {
    accessToken: string
    clientId: string
  },
  fetcher: FetchLike,
) {
  const response = await fetcher(buildVkApiUrl(VK_USER_INFO_PATH, {
    client_id: input.clientId,
  }), {
    body: new URLSearchParams({ access_token: input.accessToken }),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
    },
    method: 'POST',
  })

  return parseVkResponse<VkUserResponse>(response, {
    fallbackCode: 'VK_PROFILE_FETCH_FAILED',
    fallbackMessage: 'VK profile lookup failed.',
  })
}

export async function resolveVkIdentityFromCode(
  input: {
    clientId?: string
    code: string
    codeVerifier: string
    deviceId: string
    redirectUri: string
    state: string
  },
  deps?: {
    fetcher?: FetchLike
  },
) {
  const clientId = input.clientId ?? getVkClientId()
  if (!clientId) {
    throw new VkAuthError('VK_AUTH_NOT_CONFIGURED', 'VK auth is not configured on the server.', 503)
  }

  const fetcher = deps?.fetcher ?? fetch
  const tokenResponse = await exchangeVkAuthorizationCode({
    clientId,
    code: input.code,
    codeVerifier: input.codeVerifier,
    deviceId: input.deviceId,
    redirectUri: input.redirectUri,
    state: input.state,
  }, fetcher)

  const fallbackUserId = pickIdentifier(tokenResponse.user_id)
  if (!fallbackUserId) {
    throw new VkAuthError('VK_USER_ID_MISSING', 'VK user identifier is missing.', 401)
  }

  const accessToken = pickString(tokenResponse.access_token)

  if (pickString(tokenResponse.id_token)) {
    try {
      const publicInfo = await fetchVkPublicInfo({
        clientId,
        idToken: tokenResponse.id_token!,
      }, fetcher)

      return normalizeVkIdentity(publicInfo.user, fallbackUserId)
    } catch (error) {
      if (!accessToken) {
        throw error
      }
    }
  }

  if (!accessToken) {
    throw new VkAuthError('VK_PROFILE_FETCH_FAILED', 'VK access token is missing.', 401)
  }

  const userInfo = await fetchVkUserInfo({
    accessToken,
    clientId,
  }, fetcher)

  return normalizeVkIdentity(userInfo.user, fallbackUserId)
}

export function buildVkOAuthProfile(identity: VkIdentity): OAuthProfile {
  return {
    email: identity.email,
    first_name: identity.firstName,
    last_name: identity.lastName,
    name: buildVkDisplayName(identity),
    phone: identity.phone,
    picture: identity.avatar,
    user_id: identity.userId,
  }
}

export function buildVkOAuthUser(identity: VkIdentity): OAuthUser {
  return {
    email: identity.email ?? null,
    name: buildVkDisplayName(identity) ?? null,
  }
}

export async function createVkSession(
  identity: VkIdentity,
  deps: {
    ensureOAuthUser: (
      provider: string,
      providerAccountId: string,
      profile: OAuthProfile,
      user?: OAuthUser,
    ) => Promise<string>
    setSession: (userId: string) => Promise<void>
  },
) {
  const userId = await deps.ensureOAuthUser(
    'vk',
    identity.userId,
    buildVkOAuthProfile(identity),
    buildVkOAuthUser(identity),
  )

  await deps.setSession(userId)

  return userId
}
