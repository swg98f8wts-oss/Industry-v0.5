import test from "node:test"
import assert from "node:assert/strict"

import {
  extractFirstHttpUrl,
  normalizeShareInsightInput,
  normalizeShareInsightUrl,
  sanitizeShareInsightVariants,
  ShareInsightInputError,
} from "../lib/ai/share-insight"
import { buildGeminiShareInsightRequestBody } from "../lib/server/ai/share-insight"
import { extractShareInsightPageContextFromHtml } from "../lib/server/ai/url-context"

test("extractFirstHttpUrl trims common trailing punctuation", () => {
  assert.equal(
    extractFirstHttpUrl("Read this: https://example.com/report?q=1)."),
    "https://example.com/report?q=1",
  )
})

test("normalizeShareInsightInput detects URLs in shared text and defaults to Russian", () => {
  assert.deepEqual(
    normalizeShareInsightInput({
      text: "https://example.com/news Big funding round",
    }),
    {
      text: "https://example.com/news Big funding round",
      url: "https://example.com/news",
      locale: "ru",
    },
  )
})

test("normalizeShareInsightUrl rejects private hosts", () => {
  assert.throws(
    () => normalizeShareInsightUrl("http://127.0.0.1:3000/internal"),
    ShareInsightInputError,
  )
})

test("sanitizeShareInsightVariants keeps two to three usable drafts", () => {
  const variants = sanitizeShareInsightVariants([
    { intent: "summary", title: "Short", text: "A useful concise draft for the feed." },
    { intent: "unknown", title: "", text: "Another useful draft with a clear thesis." },
    { intent: "risks", title: "Risks", text: "A useful concise draft for the feed." },
    { intent: "thesis", title: "Extra", text: "A third useful draft for testing." },
  ])

  assert.deepEqual(
    variants.map((variant) => variant.intent),
    ["summary", "thesis", "thesis"],
  )
  assert.equal(variants.length, 3)
})

test("Gemini Share-to-Insight requests do not fetch URL context or page assets", () => {
  const body = buildGeminiShareInsightRequestBody(
    {
      text: "https://example.com/news Big funding round",
      url: "https://example.com/news",
      locale: "ru",
    },
    {
      enabled: true,
      provider: "gemini",
      geminiApiKey: "test-key",
      shareInsightModel: "gemini-2.5-flash-lite",
      factCheckModel: "gemini-2.5-flash-lite",
      shareInsightCacheTtlSeconds: 60,
      factCheckCacheTtlSeconds: 60,
      requestTimeoutMs: 1000,
      shareInsightMaxOutputTokens: 1200,
      factCheckMaxOutputTokens: 1500,
      shareInsightUrlFetchEnabled: true,
      shareInsightUrlFetchTimeoutMs: 1000,
      shareInsightUrlFetchMaxBytes: 300000,
      shareInsightUrlTextMaxChars: 4000,
    },
  )

  assert.equal("tools" in body, false)
  assert.equal(body.generationConfig.responseMimeType, "application/json")
})

test("Share-to-Insight extracts text context from HTML without image assets", () => {
  const context = extractShareInsightPageContextFromHtml(
    "https://example.com/weather",
    `
      <html>
        <head>
          <title>Weather alert for Moscow</title>
          <meta name="description" content="Heavy rain is expected this evening.">
          <meta property="og:image" content="https://s3.example.com/missing.png">
        </head>
        <body>
          <h1>Weather alert</h1>
          <p>Forecasters expect heavy rain and strong wind in the city this evening.</p>
          <script>window.asset = "https://s3.example.com/app.js"</script>
        </body>
      </html>
    `,
    { shareInsightUrlTextMaxChars: 1000 },
  )

  assert.equal(context.title, "Weather alert for Moscow")
  assert.equal(context.description, "Heavy rain is expected this evening.")
  assert.match(context.text, /heavy rain and strong wind/i)
  assert.doesNotMatch(context.text, /s3\.example\.com/)
})
