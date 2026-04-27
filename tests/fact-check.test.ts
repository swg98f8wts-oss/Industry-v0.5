import test from "node:test"
import assert from "node:assert/strict"

import {
  FactCheckInputError,
  normalizeFactCheckInput,
  sanitizeFactCheckResponse,
} from "../lib/ai/fact-check"
import { buildGeminiFactCheckRequestBody } from "../lib/server/ai/fact-check"

test("normalizeFactCheckInput trims long post text and defaults to Russian", () => {
  assert.deepEqual(
    normalizeFactCheckInput({
      postId: "post-1",
      text: "   Revenue grew 20% in 2025.   ",
    }),
    {
      postId: "post-1",
      text: "Revenue grew 20% in 2025.",
      locale: "ru",
    },
  )
})

test("normalizeFactCheckInput rejects very short text", () => {
  assert.throws(
    () => normalizeFactCheckInput({ text: "maybe" }),
    FactCheckInputError,
  )
})

test("sanitizeFactCheckResponse keeps cautious shape and fallback sources", () => {
  const result = sanitizeFactCheckResponse(
    {
      verdict: "supported",
      confidence: "high",
      summary: "The claim is supported by the available source.",
      claims: [{
        text: "Revenue grew 20% in 2025.",
        assessment: "supported",
        explanation: "The source reports the same figure.",
        sourceIds: ["s1", "missing"],
      }],
      limitations: ["One source was checked."],
    },
    [{ id: "s1", title: "Example", url: "https://example.com/report" }],
    "2026-04-27T12:00:00.000Z",
  )

  assert.equal(result.verdict, "supported")
  assert.equal(result.confidence, "high")
  assert.equal(result.claims[0]?.sourceIds.length, 1)
  assert.equal(result.sources[0]?.url, "https://example.com/report")
  assert.equal(result.checkedAt, "2026-04-27T12:00:00.000Z")
})

test("Gemini fact-check requests use Google Search grounding without structured response mime type", () => {
  const body = buildGeminiFactCheckRequestBody(
    {
      postId: "post-1",
      text: "Revenue grew 20% in 2025.",
      locale: "en",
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

  assert.deepEqual(body.tools, [{ google_search: {} }])
  assert.equal("responseMimeType" in body.generationConfig, false)
})
