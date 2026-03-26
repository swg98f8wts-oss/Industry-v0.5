import assert from 'node:assert/strict'
import { request } from 'playwright'

const baseURL = process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:3000'
const keepUsers = process.env.SMOKE_KEEP_USERS === '1'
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
    password: `Smoke-${id}!`,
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

  assert.ok(payload?.user?.id, `register ${user.username} did not return user.id`)
  return payload.user
}

async function loginUser(api, user) {
  const payload = await expectStatus(
    await api.post('/api/auth/login', {
      data: {
        email: user.email,
        password: user.password,
      },
    }),
    200,
    `login ${user.username}`,
  )

  assert.ok(payload?.user?.id, `login ${user.username} did not return user.id`)
  return payload.user
}

async function logoutUser(api, username) {
  await expectStatus(
    await api.post('/api/auth/logout'),
    200,
    `logout ${username}`,
  )
}

async function fetchMe(api, expectedEmail, label) {
  const payload = await expectStatus(await api.get('/api/auth/me'), 200, label)
  assert.equal(payload?.user?.email ?? null, expectedEmail, `${label} returned unexpected session`)
  return payload?.user ?? null
}

async function createPost(api, content) {
  const payload = await expectStatus(
    await api.post('/api/posts', {
      data: { content },
    }),
    201,
    'create post',
  )

  assert.ok(payload?.post?.id, 'create post did not return post.id')
  return payload.post
}

async function fetchPost(api, postId, label) {
  const payload = await expectStatus(await api.get(`/api/posts/${postId}`), 200, label)
  assert.equal(payload?.post?.id, postId, `${label} returned unexpected post`)
  return payload.post
}

async function createComment(api, postId, content) {
  const payload = await expectStatus(
    await api.post(`/api/posts/${postId}/comments`, {
      data: { content },
    }),
    201,
    'create comment',
  )

  assert.ok(payload?.comment?.id, 'create comment did not return comment.id')
  return payload.comment
}

async function fetchComments(api, postId) {
  const payload = await expectStatus(
    await api.get(`/api/posts/${postId}/comments`),
    200,
    'fetch comments',
  )

  return payload?.comments ?? []
}

async function waitForCommentNotification(api, { postId, actorUsername }) {
  const startedAt = Date.now()

  while (Date.now() - startedAt < pollTimeoutMs) {
    const unreadPayload = await expectStatus(
      await api.get('/api/notifications/unread'),
      200,
      'fetch unread notifications',
    )

    if (Number(unreadPayload?.unread_count ?? 0) > 0) {
      const notificationsPayload = await expectStatus(
        await api.get('/api/notifications'),
        200,
        'fetch notifications',
      )

      const notification = (notificationsPayload?.notifications ?? []).find((item) =>
        item?.type === 'comment' &&
        item?.post_id === postId &&
        item?.actor?.username === actorUsername
      )

      if (notification) {
        return notification
      }
    }

    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs))
  }

  throw new Error('Timed out waiting for comment notification')
}

async function markNotificationsRead(api) {
  const payload = await expectStatus(
    await api.post('/api/notifications/read'),
    200,
    'mark notifications read',
  )

  return payload
}

async function deleteOwnAccount(api, username) {
  const response = await api.delete('/api/auth/account')
  if (response.status() === 401) {
    return
  }

  await expectStatus(response, 200, `delete account ${username}`)
}

async function runCheck(name, fn) {
  const startedAt = Date.now()
  process.stdout.write(`\n[smoke] ${name}...\n`)
  await fn()
  process.stdout.write(`[smoke] ${name} passed in ${Date.now() - startedAt}ms\n`)
}

async function main() {
  const authorApi = await request.newContext({ baseURL })
  const commenterApi = await request.newContext({ baseURL })

  const authorUser = createUser('smokeauthor')
  const commenterUser = createUser('smokecommenter')
  let authorAccountCreated = false
  let commenterAccountCreated = false
  let createdPost = null

  try {
    await runCheck('auth register/logout/login', async () => {
      await registerUser(authorApi, authorUser)
      authorAccountCreated = true

      const registeredMe = await fetchMe(authorApi, authorUser.email, 'fetch me after register')
      assert.equal(registeredMe?.username, authorUser.username, 'registered session has wrong username')

      await logoutUser(authorApi, authorUser.username)
      await fetchMe(authorApi, null, 'fetch me after logout')

      await loginUser(authorApi, authorUser)
      const loggedInMe = await fetchMe(authorApi, authorUser.email, 'fetch me after login')
      assert.equal(loggedInMe?.username, authorUser.username, 'logged-in session has wrong username')
    })

    await runCheck('create and fetch post', async () => {
      createdPost = await createPost(authorApi, `Smoke post ${createId()}`)
      assert.equal(createdPost?.content?.length > 0, true, 'created post has empty content')

      const fetchedPost = await fetchPost(authorApi, createdPost.id, 'fetch created post')
      assert.equal(fetchedPost?.id, createdPost.id, 'fetched post id mismatch')
      assert.equal(fetchedPost?.content, createdPost.content, 'fetched post content mismatch')
    })

    await runCheck('comment creates notification', async () => {
      await registerUser(commenterApi, commenterUser)
      commenterAccountCreated = true

      const comment = await createComment(
        commenterApi,
        createdPost.id,
        `Smoke comment ${createId()}`,
      )
      assert.ok(comment?.id, 'comment response is missing id')

      const comments = await fetchComments(authorApi, createdPost.id)
      assert.equal(
        comments.some((item) => item?.id === comment.id),
        true,
        'created comment is missing from comments list',
      )

      const notification = await waitForCommentNotification(authorApi, {
        postId: createdPost.id,
        actorUsername: commenterUser.username,
      })

      assert.equal(notification.type, 'comment', 'notification type mismatch')
      assert.equal(notification.post_id, createdPost.id, 'notification post mismatch')
      assert.equal(notification.actor.username, commenterUser.username, 'notification actor mismatch')

      const readResult = await markNotificationsRead(authorApi)
      assert.equal(Number(readResult?.unread_count ?? -1), 0, 'notifications were not fully marked as read')

      const unreadPayload = await expectStatus(
        await authorApi.get('/api/notifications/unread'),
        200,
        'fetch unread notifications after read',
      )
      assert.equal(Number(unreadPayload?.unread_count ?? -1), 0, 'unread count did not reset to 0')
    })

    process.stdout.write('\n[smoke] All checks passed.\n')
  } finally {
    if (!keepUsers) {
      if (commenterAccountCreated) {
        await deleteOwnAccount(commenterApi, commenterUser.username).catch((error) => {
          console.error(`[smoke] cleanup failed for ${commenterUser.username}:`, error)
        })
      }

      if (authorAccountCreated) {
        await deleteOwnAccount(authorApi, authorUser.username).catch((error) => {
          console.error(`[smoke] cleanup failed for ${authorUser.username}:`, error)
        })
      }
    }

    await Promise.allSettled([
      authorApi.dispose(),
      commenterApi.dispose(),
    ])
  }
}

main().catch((error) => {
  console.error('\n[smoke] Failed:', error)
  process.exit(1)
})
