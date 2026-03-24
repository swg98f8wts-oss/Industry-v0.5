const DEFAULT_PASSWORD = 'secret123'
const DEFAULT_BASE_URL = process.env.SEED_BASE_URL?.trim() || 'http://127.0.0.1:3005'

const demoUsers = [
  {
    key: 'alexei_dev',
    username: 'alexei_dev',
    displayName: 'Алексей Воронцов',
    email: 'alexei.dev@industry.demo',
  },
  {
    key: 'olga_market',
    username: 'olga_market',
    displayName: 'Ольга Смирнова',
    email: 'olga.market@industry.demo',
  },
  {
    key: 'roman_policy',
    username: 'roman_policy',
    displayName: 'Роман Беляев',
    email: 'roman.policy@industry.demo',
  },
  {
    key: 'mila_design',
    username: 'mila_design',
    displayName: 'Mila Carter',
    email: 'mila.design@industry.demo',
  },
  {
    key: 'denis_founder',
    username: 'denis_founder',
    displayName: 'Денис Крылов',
    email: 'denis.founder@industry.demo',
  },
  {
    key: 'sara_ops',
    username: 'sara_ops',
    displayName: 'Sara Lin',
    email: 'sara.ops@industry.demo',
  },
]

const demoPosts = [
  {
    userKey: 'alexei_dev',
    content: 'Запустили тестовый каталог подрядчиков для малого производства. Хочу понять, какие фильтры важнее всего на первом экране.',
    tags: ['#industry', '#b2b', '#dev'],
  },
  {
    userKey: 'alexei_dev',
    content: 'Если делать публичный API для рынка услуг, что вы считаете базовым минимумом: rate limit, webhooks, audit log?',
    tags: ['#api', '#product'],
  },
  {
    userKey: 'olga_market',
    content: 'Для новой соцсети важнее всего не growth hack, а понятная первая неделя для пользователя. Нужны простые сценарии и ясная лента.',
    tags: ['#marketing', '#community'],
  },
  {
    userKey: 'olga_market',
    content: 'Какие три экрана вы бы оставили в онбординге для b2b-аудитории из РФ и СНГ?',
    tags: ['#onboarding', '#mvp'],
  },
  {
    userKey: 'roman_policy',
    content: 'Муниципальные сервисы часто проигрывают не по идее, а по UX. Нужны короче формы, меньше жаргона и понятный статус заявки.',
    tags: ['#policy', '#ux'],
  },
  {
    userKey: 'roman_policy',
    content: 'Как выстроить открытую обратную связь для городских инициатив, чтобы обсуждение не превращалось в шум?',
    tags: ['#civictech', '#discussion'],
  },
  {
    userKey: 'mila_design',
    content: 'Search feels more trustworthy when topics and people are clearly separated. Mixed results save space but increase hesitation.',
    tags: ['#design', '#search'],
  },
  {
    userKey: 'mila_design',
    content: 'Compose should feel light: one text area, one clear primary action, no guessing. Everything else can stay secondary.',
    tags: ['#design', '#compose'],
  },
  {
    userKey: 'denis_founder',
    content: 'Мне интересны ниши, где можно быстро собрать компетентное комьюнити вокруг новостей и практических разборов, а не только мемов.',
    tags: ['#founder', '#market'],
  },
  {
    userKey: 'denis_founder',
    content: 'B2B пользователи готовы платить не за “AI”, а за понятную экономию времени. Value proposition надо формулировать жестче.',
    tags: ['#pricing', '#saas'],
  },
  {
    userKey: 'sara_ops',
    content: 'Retention starts when users see useful people and useful topics in the first session. Empty feeds kill habit before it starts.',
    tags: ['#retention', '#ops'],
  },
  {
    userKey: 'sara_ops',
    content: 'Notifications should explain why something matters. “New activity” is weak; “Alexei replied to your post about API” is useful.',
    tags: ['#notifications', '#product'],
  },
]

async function request(path, {
  method = 'GET',
  body,
  cookie,
  timeoutMs = 90_000,
} = {}) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(`${DEFAULT_BASE_URL}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })

    const data = await response.json().catch(() => null)
    return {
      ok: response.ok,
      status: response.status,
      data,
      cookie: response.headers.get('set-cookie'),
    }
  } finally {
    clearTimeout(timeout)
  }
}

async function registerOrLogin(user) {
  const registerResult = await request('/api/auth/register', {
    method: 'POST',
    body: {
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      password: DEFAULT_PASSWORD,
    },
  })

  if (registerResult.ok && registerResult.cookie) {
    return registerResult.cookie
  }

  if (registerResult.status !== 409) {
    throw new Error(`Register failed for ${user.username}: ${registerResult.data?.error || registerResult.status}`)
  }

  const loginResult = await request('/api/auth/login', {
    method: 'POST',
    body: {
      email: user.email,
      password: DEFAULT_PASSWORD,
    },
  })

  if (!loginResult.ok || !loginResult.cookie) {
    throw new Error(`Login failed for ${user.username}: ${loginResult.data?.error || loginResult.status}`)
  }

  return loginResult.cookie
}

async function fetchCurrentUser(cookie) {
  const result = await request('/api/auth/me', { cookie })
  if (!result.ok || !result.data?.user) {
    throw new Error(`Failed to fetch current user: ${result.data?.error || result.status}`)
  }
  return result.data.user
}

async function fetchUserPosts(userId) {
  const result = await request(`/api/posts?userId=${encodeURIComponent(userId)}`)
  if (!result.ok) {
    throw new Error(`Failed to fetch user posts: ${result.data?.error || result.status}`)
  }
  return Array.isArray(result.data?.posts) ? result.data.posts : []
}

async function createPost(cookie, post) {
  const result = await request('/api/posts', {
    method: 'POST',
    cookie,
    body: {
      content: post.content,
      tags: post.tags,
    },
  })

  if (!result.ok) {
    throw new Error(`Post create failed: ${result.data?.error || result.status}`)
  }

  return result.data?.post ?? null
}

async function main() {
  const seededUsers = []

  for (const user of demoUsers) {
    console.log(`[seed] user ${user.username}`)
    const cookie = await registerOrLogin(user)
    const currentUser = await fetchCurrentUser(cookie)
    const existingPosts = await fetchUserPosts(currentUser.id)
    const existingContent = new Set(existingPosts.map((post) => String(post.content)))

    for (const post of demoPosts.filter((entry) => entry.userKey === user.key)) {
      if (existingContent.has(post.content)) {
        console.log(`  [skip] ${post.content.slice(0, 48)}`)
        continue
      }

      console.log(`  [post] ${post.content.slice(0, 48)}`)
      await createPost(cookie, post)
      existingContent.add(post.content)
    }

    seededUsers.push({
      username: user.username,
      email: user.email,
      password: DEFAULT_PASSWORD,
    })
  }

  const feedResult = await request('/api/posts?tab=for-you&limit=20')
  const followingResult = await request('/api/posts?tab=following&limit=20')

  console.log(JSON.stringify({
    baseUrl: DEFAULT_BASE_URL,
    seededUsers,
    totals: {
      forYouPosts: Array.isArray(feedResult.data?.posts) ? feedResult.data.posts.length : null,
      followingPosts: Array.isArray(followingResult.data?.posts) ? followingResult.data.posts.length : null,
    },
  }, null, 2))
}

await main()
