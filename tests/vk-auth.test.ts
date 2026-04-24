import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildVkAuthorizeUrl,
  createVkCodeChallenge,
  createVkSession,
  resolveVkIdentityFromCode,
  VkAuthError,
} from '../lib/server/auth/vk'
import {
  getSocialProviderAvailability,
  getVkMobileRedirectUris,
  getVkWebRedirectUri,
} from '../lib/server/auth/env'

async function withEnv(
  values: Record<string, string | undefined>,
  run: () => Promise<void> | void,
) {
  const previous = new Map<string, string | undefined>()

  for (const [key, value] of Object.entries(values)) {
    previous.set(key, process.env[key])
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }

  try {
    await run()
  } finally {
    for (const [key, value] of previous.entries()) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  }
}

test('VK env helpers expose redirect configuration and provider availability', { concurrency: false }, async () => {
  await withEnv({
    AUTH_URL: 'https://industry.example',
    GOOGLE_CLIENT_ID: 'google-id',
    GOOGLE_CLIENT_SECRET: 'google-secret',
    APPLE_CLIENT_ID: undefined,
    APPLE_CLIENT_SECRET: undefined,
    VK_CLIENT_ID: 'vk-app-id',
    VK_MOBILE_REDIRECT_URIS: 'industry://auth/vk, exp://127.0.0.1:8081/--/auth/vk ',
    VK_WEB_REDIRECT_URI: undefined,
  }, () => {
    assert.deepEqual(getSocialProviderAvailability(), {
      apple: false,
      google: true,
      vk: true,
    })

    assert.equal(getVkWebRedirectUri(), 'https://industry.example/api/auth/vk/callback')
    assert.deepEqual(getVkMobileRedirectUris(), [
      'industry://auth/vk',
      'exp://127.0.0.1:8081/--/auth/vk',
    ])
  })
})

test('buildVkAuthorizeUrl includes PKCE and VK app identifiers', () => {
  const url = new URL(buildVkAuthorizeUrl({
    clientId: '123456',
    codeChallenge: createVkCodeChallenge('verifier-value'),
    redirectUri: 'https://industry.example/api/auth/vk/callback',
    state: 'state-123',
  }))

  assert.equal(url.origin, 'https://id.vk.ru')
  assert.equal(url.pathname, '/authorize')
  assert.equal(url.searchParams.get('app_id'), '123456')
  assert.equal(url.searchParams.get('client_id'), '123456')
  assert.equal(url.searchParams.get('code_challenge_method'), 's256')
  assert.equal(url.searchParams.get('redirect_uri'), 'https://industry.example/api/auth/vk/callback')
  assert.equal(url.searchParams.get('response_type'), 'code')
  assert.equal(url.searchParams.get('state'), 'state-123')
})

test('resolveVkIdentityFromCode exchanges code and reads public profile', async () => {
  const calls: Array<{ pathname: string, body: string | null }> = []

  const identity = await resolveVkIdentityFromCode(
    {
      clientId: '123456',
      code: 'vk-code',
      codeVerifier: 'verifier-value',
      deviceId: 'device-1',
      redirectUri: 'industry://auth/vk',
      state: 'state-123',
    },
    {
      async fetcher(input, init) {
        const url = new URL(String(input))
        const body = init?.body instanceof URLSearchParams ? init.body.toString() : null
        calls.push({ body, pathname: url.pathname })

        if (url.pathname === '/oauth2/auth') {
          return Response.json({
            access_token: 'access-token',
            id_token: 'id-token',
            state: 'state-123',
            user_id: 42,
          })
        }

        if (url.pathname === '/oauth2/public_info') {
          return Response.json({
            user: {
              avatar: 'https://example.com/avatar.png',
              email: 'USER@Example.com',
              first_name: 'Pavel',
              last_name: 'Durov',
              user_id: '42',
            },
          })
        }

        throw new Error(`Unexpected fetch ${url.pathname}`)
      },
    },
  )

  assert.deepEqual(identity, {
    avatar: 'https://example.com/avatar.png',
    email: 'user@example.com',
    firstName: 'Pavel',
    lastName: 'Durov',
    phone: undefined,
    userId: '42',
  })
  assert.deepEqual(calls, [
    { body: 'code=vk-code', pathname: '/oauth2/auth' },
    { body: 'id_token=id-token', pathname: '/oauth2/public_info' },
  ])
})

test('resolveVkIdentityFromCode falls back to user_info when public_info fails', async () => {
  const identity = await resolveVkIdentityFromCode(
    {
      clientId: '123456',
      code: 'vk-code',
      codeVerifier: 'verifier-value',
      deviceId: 'device-1',
      redirectUri: 'industry://auth/vk',
      state: 'state-123',
    },
    {
      async fetcher(input) {
        const url = new URL(String(input))

        if (url.pathname === '/oauth2/auth') {
          return Response.json({
            access_token: 'access-token',
            id_token: 'id-token',
            state: 'state-123',
            user_id: 77,
          })
        }

        if (url.pathname === '/oauth2/public_info') {
          return new Response(JSON.stringify({ error: 'temporarily_unavailable' }), {
            headers: { 'Content-Type': 'application/json' },
            status: 500,
          })
        }

        if (url.pathname === '/oauth2/user_info') {
          return Response.json({
            user: {
              first_name: 'VK',
              user_id: 77,
            },
          })
        }

        throw new Error(`Unexpected fetch ${url.pathname}`)
      },
    },
  )

  assert.deepEqual(identity, {
    avatar: undefined,
    email: undefined,
    firstName: 'VK',
    lastName: undefined,
    phone: undefined,
    userId: '77',
  })
})

test('resolveVkIdentityFromCode rejects mismatched state', async () => {
  await assert.rejects(
    () => resolveVkIdentityFromCode(
      {
        clientId: '123456',
        code: 'vk-code',
        codeVerifier: 'verifier-value',
        deviceId: 'device-1',
        redirectUri: 'industry://auth/vk',
        state: 'state-123',
      },
      {
        async fetcher() {
          return Response.json({
            access_token: 'access-token',
            state: 'other-state',
            user_id: 77,
          })
        },
      },
    ),
    (error: unknown) =>
      error instanceof VkAuthError
      && error.code === 'VK_STATE_MISMATCH'
      && error.status === 401,
  )
})

test('createVkSession links the VK account and sets the regular app session', async () => {
  const calls: Array<unknown> = []
  let sessionUserId: string | null = null

  const userId = await createVkSession(
    {
      email: 'user@example.com',
      firstName: 'Pavel',
      lastName: 'Durov',
      userId: '42',
    },
    {
      async ensureOAuthUser(provider, providerAccountId, profile, user) {
        calls.push({ provider, providerAccountId, profile, user })
        return 'user-123'
      },
      async setSession(targetUserId) {
        sessionUserId = targetUserId
      },
    },
  )

  assert.equal(userId, 'user-123')
  assert.equal(sessionUserId, 'user-123')
  assert.deepEqual(calls, [
    {
      profile: {
        email: 'user@example.com',
        first_name: 'Pavel',
        last_name: 'Durov',
        name: 'Pavel Durov',
        phone: undefined,
        picture: undefined,
        user_id: '42',
      },
      provider: 'vk',
      providerAccountId: '42',
      user: {
        email: 'user@example.com',
        name: 'Pavel Durov',
      },
    },
  ])
})
