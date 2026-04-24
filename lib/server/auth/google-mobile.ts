import { OAuth2Client, type TokenPayload } from 'google-auth-library'
import { getGoogleIdTokenAllowedClientIds, type MobileGooglePlatform } from './env'

export type { MobileGooglePlatform } from './env'

type OAuthProfile = Record<string, unknown>
type OAuthUser = {
  email?: string | null
  name?: string | null
}

export type VerifiedGoogleIdentity = {
  aud: string
  email: string
  exp: number
  familyName?: string
  givenName?: string
  iss: string
  name?: string
  picture?: string
  sub: string
}

export class GoogleMobileAuthError extends Error {
  code: string
  status: number

  constructor(code: string, message: string, status = 401) {
    super(message)
    this.name = 'GoogleMobileAuthError'
    this.code = code
    this.status = status
  }
}

type GoogleIdTokenVerifier = Pick<OAuth2Client, 'verifyIdToken'>

const GOOGLE_TOKEN_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com'])

const globalForGoogleMobileAuth = globalThis as typeof globalThis & {
  __industryGoogleOAuthClient?: OAuth2Client
}

function getGoogleIdTokenVerifier(): GoogleIdTokenVerifier {
  if (!globalForGoogleMobileAuth.__industryGoogleOAuthClient) {
    globalForGoogleMobileAuth.__industryGoogleOAuthClient = new OAuth2Client()
  }

  return globalForGoogleMobileAuth.__industryGoogleOAuthClient
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase()
}

function pickString(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

function isVerifiedEmail(value: TokenPayload['email_verified']) {
  return value === true
}

function dedupe(values: Array<string | undefined>) {
  return Array.from(new Set(values.filter((value): value is string => typeof value === 'string' && value.length > 0)))
}

export function buildGoogleOAuthProfile(identity: VerifiedGoogleIdentity): OAuthProfile {
  return {
    email: identity.email,
    family_name: identity.familyName,
    given_name: identity.givenName,
    name: identity.name,
    picture: identity.picture,
    sub: identity.sub,
  }
}

export function buildGoogleOAuthUser(identity: VerifiedGoogleIdentity): OAuthUser {
  return {
    email: identity.email,
    name: identity.name ?? null,
  }
}

export async function verifyGoogleIdToken(
  idToken: string,
  input: {
    audiences?: string[]
    client?: GoogleIdTokenVerifier
    now?: number
    platform: MobileGooglePlatform
  },
) {
  const audiences = dedupe(
    (input.audiences && input.audiences.length > 0)
      ? input.audiences
      : getGoogleIdTokenAllowedClientIds(input.platform),
  )

  if (audiences.length === 0) {
    throw new GoogleMobileAuthError(
      'GOOGLE_AUTH_NOT_CONFIGURED',
      'Google mobile sign-in is not configured on the server.',
      503,
    )
  }

  let payload: TokenPayload | undefined

  try {
    const ticket = await (input.client ?? getGoogleIdTokenVerifier()).verifyIdToken({
      idToken,
      audience: audiences,
    })
    payload = ticket.getPayload()
  } catch (error) {
    console.error('Google ID token verification failed:', error)
    throw new GoogleMobileAuthError('INVALID_GOOGLE_ID_TOKEN', 'Google ID token verification failed.', 401)
  }

  if (!payload) {
    throw new GoogleMobileAuthError('INVALID_GOOGLE_ID_TOKEN', 'Google ID token payload is missing.', 401)
  }

  const issuer = pickString(payload.iss)
  if (!issuer || !GOOGLE_TOKEN_ISSUERS.has(issuer)) {
    throw new GoogleMobileAuthError('INVALID_GOOGLE_ID_TOKEN', 'Google token issuer is invalid.', 401)
  }

  const audience = pickString(payload.aud)
  if (!audience || !audiences.includes(audience)) {
    throw new GoogleMobileAuthError('INVALID_GOOGLE_ID_TOKEN', 'Google token audience is invalid.', 401)
  }

  const expiresAt = typeof payload.exp === 'number' ? payload.exp : Number.NaN
  if (!Number.isFinite(expiresAt) || expiresAt * 1000 <= (input.now ?? Date.now())) {
    throw new GoogleMobileAuthError('GOOGLE_ID_TOKEN_EXPIRED', 'Google ID token has expired.', 401)
  }

  const subject = pickString(payload.sub)
  if (!subject) {
    throw new GoogleMobileAuthError('INVALID_GOOGLE_ID_TOKEN', 'Google token subject is missing.', 401)
  }

  const email = pickString(payload.email)
  if (!email) {
    throw new GoogleMobileAuthError('GOOGLE_EMAIL_REQUIRED', 'Google account email is required.', 400)
  }

  if (!isVerifiedEmail(payload.email_verified)) {
    throw new GoogleMobileAuthError('GOOGLE_EMAIL_NOT_VERIFIED', 'Google account email is not verified.', 403)
  }

  return {
    aud: audience,
    email: normalizeEmail(email),
    exp: expiresAt,
    familyName: pickString(payload.family_name),
    givenName: pickString(payload.given_name),
    iss: issuer,
    name: pickString(payload.name),
    picture: pickString(payload.picture),
    sub: subject,
  } satisfies VerifiedGoogleIdentity
}

export async function createGoogleMobileSession(
  identity: VerifiedGoogleIdentity,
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
    'google',
    identity.sub,
    buildGoogleOAuthProfile(identity),
    buildGoogleOAuthUser(identity),
  )

  await deps.setSession(userId)

  return userId
}
