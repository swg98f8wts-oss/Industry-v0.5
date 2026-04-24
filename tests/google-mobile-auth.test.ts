import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createGoogleMobileSession,
  GoogleMobileAuthError,
  verifyGoogleIdToken,
} from '../lib/server/auth/google-mobile'
import { getGoogleIdTokenAllowedClientIds } from '../lib/server/auth/env'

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

test('google mobile audience allowlist reuses web client ID and appends mobile IDs', { concurrency: false }, async () => {
  await withEnv({
    GOOGLE_CLIENT_ID: 'web-client',
    GOOGLE_IOS_CLIENT_ID: 'ios-client',
    GOOGLE_ANDROID_CLIENT_ID: 'android-client',
    GOOGLE_MOBILE_CLIENT_IDS: 'shared-one, ios-client, shared-two ',
  }, () => {
    assert.deepEqual(
      getGoogleIdTokenAllowedClientIds('ios'),
      ['web-client', 'ios-client', 'shared-one', 'shared-two'],
    )

    assert.deepEqual(
      getGoogleIdTokenAllowedClientIds('android'),
      ['web-client', 'android-client', 'shared-one', 'ios-client', 'shared-two'],
    )
  })
})

test('verifyGoogleIdToken enforces audience, issuer, expiry, and verified email', { concurrency: false }, async () => {
  const now = Date.UTC(2026, 3, 23, 10, 0, 0)

  await withEnv({
    GOOGLE_CLIENT_ID: 'web-client',
    GOOGLE_IOS_CLIENT_ID: 'ios-client',
    GOOGLE_ANDROID_CLIENT_ID: undefined,
    GOOGLE_MOBILE_CLIENT_IDS: undefined,
  }, async () => {
    let seenAudience: string[] | undefined

    const identity = await verifyGoogleIdToken('token', {
      platform: 'ios',
      now,
      client: {
        async verifyIdToken(input: { audience?: string | string[] }) {
          seenAudience = Array.isArray(input.audience) ? input.audience : [String(input.audience)]

          return {
            getPayload() {
              return {
                aud: 'ios-client',
                email: 'USER@Example.com',
                email_verified: true,
                exp: Math.floor(now / 1000) + 300,
                family_name: 'Lovelace',
                given_name: 'Ada',
                iss: 'https://accounts.google.com',
                name: 'Ada Lovelace',
                picture: 'https://example.com/ada.png',
                sub: 'google-sub-123',
              }
            },
          } as never
        },
      } as never,
    })

    assert.deepEqual(seenAudience, ['web-client', 'ios-client'])
    assert.deepEqual(identity, {
      aud: 'ios-client',
      email: 'user@example.com',
      exp: Math.floor(now / 1000) + 300,
      familyName: 'Lovelace',
      givenName: 'Ada',
      iss: 'https://accounts.google.com',
      name: 'Ada Lovelace',
      picture: 'https://example.com/ada.png',
      sub: 'google-sub-123',
    })
  })
})

test('verifyGoogleIdToken rejects unverified email addresses', { concurrency: false }, async () => {
  await withEnv({
    GOOGLE_CLIENT_ID: 'web-client',
    GOOGLE_IOS_CLIENT_ID: 'ios-client',
    GOOGLE_MOBILE_CLIENT_IDS: undefined,
  }, async () => {
    await assert.rejects(
      () => verifyGoogleIdToken('token', {
        platform: 'ios',
        now: Date.UTC(2026, 3, 23, 10, 0, 0),
        client: {
          async verifyIdToken() {
            return {
              getPayload() {
                return {
                  aud: 'ios-client',
                  email: 'user@example.com',
                  email_verified: false,
                  exp: Math.floor(Date.UTC(2026, 3, 23, 10, 5, 0) / 1000),
                  iss: 'https://accounts.google.com',
                  sub: 'google-sub-123',
                }
              },
            } as never
          },
        } as never,
      }),
      (error: unknown) =>
        error instanceof GoogleMobileAuthError
        && error.code === 'GOOGLE_EMAIL_NOT_VERIFIED'
        && error.status === 403,
    )
  })
})

test('createGoogleMobileSession links on google sub and sets the regular session cookie', async () => {
  const calls: Array<unknown> = []
  let sessionUserId: string | null = null

  const userId = await createGoogleMobileSession(
    {
      aud: 'ios-client',
      email: 'user@example.com',
      exp: Math.floor(Date.UTC(2026, 3, 23, 10, 5, 0) / 1000),
      iss: 'https://accounts.google.com',
      name: 'Ada Lovelace',
      sub: 'google-sub-123',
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
      provider: 'google',
      providerAccountId: 'google-sub-123',
      profile: {
        email: 'user@example.com',
        family_name: undefined,
        given_name: undefined,
        name: 'Ada Lovelace',
        picture: undefined,
        sub: 'google-sub-123',
      },
      user: {
        email: 'user@example.com',
        name: 'Ada Lovelace',
      },
    },
  ])
})
