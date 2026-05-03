/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const root = path.join(__dirname, "..")
const readSource = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8")

const postIdRoutes = [
  "app/api/posts/[id]/route.ts",
  "app/api/posts/[id]/comments/route.ts",
  "app/api/posts/[id]/like/route.ts",
  "app/api/posts/[id]/bookmark/route.ts",
  "app/api/posts/[id]/repost/route.ts",
  "app/api/posts/[id]/poll-vote/route.ts",
  "app/api/posts/[id]/report/route.ts",
]

test("post id API routes reject malformed ids before database access", () => {
  for (const relativePath of postIdRoutes) {
    const source = readSource(relativePath)

    assert.match(
      source,
      /import \{ isUuid \} from ['"]@\/lib\/events\/types['"]/,
      `${relativePath} should import the UUID validator`,
    )

    assert.match(
      source,
      /if \(!isUuid\(postId\)\) \{[\s\S]*Invalid post id[\s\S]*status: 400/,
      `${relativePath} should reject malformed post ids with a 400 before querying`,
    )
  }
})
