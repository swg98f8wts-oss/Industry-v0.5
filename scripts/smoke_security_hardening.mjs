import assert from 'node:assert/strict'
import { request } from 'playwright'

const baseURL = process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:3000'
const pollTimeoutMs = 8_000
const pollIntervalMs = 250

function createId() {
  return `${Date.now()}${Math.random().toString(36).slice(2, 8)}`
}

function createUser(prefix) {
  const id = createId()
  const username = `${prefix}${id}`.toLowerCase().slice(0, 30)

  return {
    username,
    displayName: `${prefix} ${id.slice(-4)}`,
    email: `${username}@example.com`,
    password: `Smoke${id}9`,
  }
}

async function readJson(response) {
  const text = await response.text()

  try {
    return {
      text,
      data: text ? JSON.parse(text) : null,
    }
  } catch {
    return {
      text,
      data: null,
    }
  }
}

async function expectStatus(response, expectedStatus, label) {
  const { text, data } = await readJson(response)
  assert.equal(
    response.status(),
    expectedStatus,
    `${label} failed with ${response.status()}: ${text || '<empty response>'}`,
  )

  return data
}

async function registerUser(api, user) {
  const payload = await expectStatus(
    await api.post('/api/auth/register', { data: user }),
    201,
    `register ${user.username}`,
  )

  assert.ok(payload?.user?.id, 'register did not return user.id')
  return payload.user
}

async function loginUser(api, user, expectedStatus = 200) {
  const response = await api.post('/api/auth/login', {
    data: {
      email: user.email,
      password: user.password,
    },
  })

  if (expectedStatus !== 200) {
    const { data, text } = await readJson(response)
    assert.equal(
      response.status(),
      expectedStatus,
      `login ${user.username} expected ${expectedStatus} but got ${response.status()}: ${text || '<empty>'}`,
    )
    return data
  }

  const payload = await expectStatus(response, 200, `login ${user.username}`)
  assert.ok(payload?.user?.id, 'login did not return user.id')
  return payload.user
}

async function fetchMe(api, expectedEmail, label) {
  const payload = await expectStatus(await api.get('/api/auth/me'), 200, label)
  assert.equal(payload?.user?.email ?? null, expectedEmail, `${label} returned unexpected session`)
  return payload?.user ?? null
}

async function waitForNotificationType(api, expectedType) {
  const startedAt = Date.now()

  while (Date.now() - startedAt < pollTimeoutMs) {
    const payload = await expectStatus(await api.get('/api/notifications'), 200, `fetch notifications for ${expectedType}`)
    const notification = (payload?.notifications ?? []).find((item) => item?.type === expectedType)
    if (notification) {
      return notification
    }

    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs))
  }

  throw new Error(`Timed out waiting for ${expectedType} notification`)
}

async function runCheck(name, fn) {
  const startedAt = Date.now()
  process.stdout.write(`\n[security-smoke] ${name}...\n`)
  await fn()
  process.stdout.write(`[security-smoke] ${name} passed in ${Date.now() - startedAt}ms\n`)
}

async function main() {
  const primaryApi = await request.newContext({ baseURL })
  const secondDeviceApi = await request.newContext({ baseURL })
  const stalePasswordApi = await request.newContext({ baseURL })
  const lockApi = await request.newContext({ baseURL })

  const user = createUser('securityuser')
  const originalPassword = user.password
  const updatedEmail = `updated.${user.email}`
  const updatedPassword = `${user.password}A`

  try {
    await runCheck('security headers', async () => {
      const response = await primaryApi.get('/')
      assert.equal(response.status(), 200, 'home page did not return 200')
      assert.equal(response.headers()['x-frame-options'], 'DENY', 'X-Frame-Options mismatch')
      assert.equal(response.headers()['x-content-type-options'], 'nosniff', 'X-Content-Type-Options mismatch')
      assert.equal(response.headers()['referrer-policy'], 'strict-origin-when-cross-origin', 'Referrer-Policy mismatch')
      assert.match(response.headers()['permissions-policy'] ?? '', /camera=\(\)/, 'Permissions-Policy missing camera restriction')
      assert.match(response.headers()['content-security-policy'] ?? '', /default-src 'self'/, 'CSP missing default-src')
    })

    await runCheck('register and change email', async () => {
      await registerUser(primaryApi, user)
      await fetchMe(primaryApi, user.email, 'fetch me after register')

      await expectStatus(
        await primaryApi.put('/api/auth/account/email', {
          data: {
            currentPassword: user.password,
            email: updatedEmail,
          },
        }),
        200,
        'change email',
      )

      user.email = updatedEmail
      await fetchMe(primaryApi, updatedEmail, 'fetch me after email change')

      const notification = await waitForNotificationType(primaryApi, 'security_email_changed')
      assert.equal(notification.actor.username, 'security', 'security email notification actor mismatch')
    })

    await runCheck('change password invalidates old credentials but keeps current session', async () => {
      await expectStatus(
        await primaryApi.put('/api/auth/account/password', {
          data: {
            currentPassword: user.password,
            newPassword: updatedPassword,
          },
        }),
        200,
        'change password',
      )

      user.password = updatedPassword
      await fetchMe(primaryApi, updatedEmail, 'fetch me after password change')

      const notification = await waitForNotificationType(primaryApi, 'security_password_changed')
      assert.equal(notification.actor.username, 'security', 'security password notification actor mismatch')

      await loginUser(stalePasswordApi, {
        ...user,
        password: originalPassword,
      }, 401)

      await loginUser(secondDeviceApi, user)
      await fetchMe(secondDeviceApi, updatedEmail, 'fetch me on second device after login')
    })

    await runCheck('logout all devices invalidates every session', async () => {
      await expectStatus(
        await primaryApi.post('/api/auth/logout-all'),
        200,
        'logout all devices',
      )

      await fetchMe(primaryApi, null, 'fetch me after logout-all on primary device')
      await fetchMe(secondDeviceApi, null, 'fetch me after logout-all on second device')
    })

    await runCheck('failed login protection blocks repeated bad passwords', async () => {
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        await loginUser(lockApi, { ...user, password: `${user.password}-wrong` }, 401)
      }

      await loginUser(lockApi, { ...user, password: `${user.password}-wrong` }, 429)
    })

    process.stdout.write('\n[security-smoke] all checks passed\n')
  } finally {
    await Promise.all([
      primaryApi.dispose(),
      secondDeviceApi.dispose(),
      stalePasswordApi.dispose(),
      lockApi.dispose(),
    ])
  }
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : String(error))
  process.exit(1)
})
