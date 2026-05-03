/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const root = path.join(__dirname, "..")
const readSource = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8")

const ts = require(path.join(root, "node_modules", "typescript"))
require.extensions[".ts"] = function compileTs(module, filename) {
  const source = fs.readFileSync(filename, "utf8")
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: filename,
  }).outputText
  module._compile(compiled, filename)
}

function withEnv(values, run) {
  const previous = new Map()

  for (const [key, value] of Object.entries(values)) {
    previous.set(key, process.env[key])
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }

  try {
    return run()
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

test("production auth never falls back to the repository dev secret", { concurrency: false }, () => {
  const { getAuthSecret } = require(path.join(root, "lib", "server", "auth", "env.ts"))

  const secret = withEnv({
    AUTH_SECRET: undefined,
    AUTH_URL: undefined,
    NEXTAUTH_URL: undefined,
    NODE_ENV: "production",
  }, () => getAuthSecret())

  assert.equal(secret, undefined)
})

test("signed-only sessions verify the stored session version before trusting a cookie", () => {
  const sessionSource = readSource("lib/server/auth/session.ts")
  const signedSessionBody = sessionSource.match(/export async function getSignedSession\(\)[\s\S]*?\n\}/)?.[0] ?? ""

  assert.match(signedSessionBody, /getSessionVersion\(decodedSession\.userId\)/)
  assert.match(signedSessionBody, /currentSessionVersion[\s\S]*decodedSession\.sessionVersion/)
})

test("secure custom sessions use a host-prefixed cookie and clear the legacy cookie", () => {
  const sessionSource = readSource("lib/server/auth/session.ts")

  assert.match(sessionSource, /const SESSION_COOKIE = ['"]__Host-session_token['"]/)
  assert.match(sessionSource, /const LEGACY_SESSION_COOKIE = ['"]session_token['"]/)
  assert.match(sessionSource, /function getSessionCookieName\(\)[\s\S]*shouldUseSecureCookies\(\)[\s\S]*SESSION_COOKIE[\s\S]*LEGACY_SESSION_COOKIE/)
  assert.match(sessionSource, /expireCookie\(SESSION_COOKIE\)[\s\S]*expireCookie\(LEGACY_SESSION_COOKIE\)/)
  assert.match(sessionSource, /if \(!shouldUseSecureCookies\(\)\) \{[\s\S]*LEGACY_SESSION_COOKIE/)
})

test("production session and VK cookies keep the secure flag even when auth URL is blank", () => {
  const sessionSource = readSource("lib/server/auth/session.ts")
  const vkSource = readSource("lib/server/auth/vk.ts")

  assert.match(sessionSource, /if \(process\.env\.NODE_ENV === ['"]production['"]\) \{\s*return true\s*\}/)
  assert.match(vkSource, /if \(process\.env\.NODE_ENV === ['"]production['"]\) \{\s*return true\s*\}/)
})

test("post event recording requires read access to the target post", () => {
  const routeSource = readSource("app/api/post-events/route.ts")

  assert.match(routeSource, /loadPostAccessContext\(db, session\.userId, postId\)/)
  assert.match(routeSource, /if \(!accessContext\?\.canRead\)/)
})

test("post deletion storage cleanup treats community banners as referenced objects", () => {
  const deleteRouteSource = readSource("app/api/posts/[id]/route.ts")

  assert.match(deleteRouteSource, /FROM communities/)
  assert.match(deleteRouteSource, /banner_url AS url/)
  assert.match(deleteRouteSource, /\.\.\.communityRows\.map\(\(row\) => row\.url\)/)
})

test("post read queries only expose quoted posts that remain visible to the current viewer", () => {
  const postsRouteSource = readSource("app/api/posts/route.ts")
  const postDetailSource = readSource("app/api/posts/[id]/route.ts")
  const likedSource = readSource("app/api/posts/liked/route.ts")
  const bookmarkedSource = readSource("app/api/posts/bookmarked/route.ts")
  const forYouSource = readSource("lib/feed/for-you.ts")
  const hydrateSource = readSource("lib/feed/hydrate.ts")

  for (const source of [postsRouteSource, postDetailSource, likedSource, bookmarkedSource, forYouSource, hydrateSource]) {
    assert.match(source, /LEFT JOIN posts qp[\s\S]*qp\.moderation_status = 'visible'/)
    assert.match(source, /quoted_author\.is_private|qu\.is_private/)
  }
})

test("Rutube embeds require the real rutube.ru host boundary", () => {
  const { extractPostEmbeds } = require(path.join(root, "lib", "post-embeds.ts"))
  const embedComponentSource = readSource("components/post-embeds.tsx")

  const attacker = extractPostEmbeds("https://attacker-rutube.ru/play/embed/abc")
  const legitimate = extractPostEmbeds("https://rutube.ru/play/embed/abc")
  const subdomain = extractPostEmbeds("https://video.rutube.ru/play/embed/abc")

  assert.notEqual(attacker.embeds[0]?.provider, "rutube")
  assert.equal(legitimate.embeds[0]?.provider, "rutube")
  assert.equal(subdomain.embeds[0]?.provider, "rutube")
  assert.match(embedComponentSource, /sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"/)
  assert.match(embedComponentSource, /referrerPolicy="strict-origin-when-cross-origin"/)
})
