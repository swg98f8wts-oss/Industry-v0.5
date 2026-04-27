import crypto from 'node:crypto'
import {
  normalizeFactCheckInput,
  sanitizeFactCheckResponse,
  type FactCheckResponse,
  type FactCheckSource,
  type NormalizedFactCheckInput,
} from '@/lib/ai/fact-check'
import { getAiConfig, type AiConfig } from '@/lib/server/ai/config'
import {
  AiGenerationError,
  AiProviderNetworkError,
  AiUnavailableError,
} from '@/lib/server/ai/share-insight'

type GeminiGroundingChunk = {
  web?: {
    uri?: string
    title?: string
  }
}

type GeminiGroundingMetadata = {
  webSearchQueries?: string[]
  groundingChunks?: GeminiGroundingChunk[]
  grounding_chunks?: GeminiGroundingChunk[]
}

type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string
      }>
    }
    groundingMetadata?: GeminiGroundingMetadata
    grounding_metadata?: GeminiGroundingMetadata
  }>
  error?: {
    message?: string
    status?: string
  }
}

function localeName(locale: NormalizedFactCheckInput['locale']) {
  return locale === 'ru' ? 'Russian' : 'English'
}

function buildFactCheckPrompt(input: NormalizedFactCheckInput) {
  const language = localeName(input.locale)

  return `You are a careful fact-checking assistant for Industry, a professional social network.

Check the post below only because the viewer explicitly requested it. Use Google Search grounding when factual verification needs current or external sources.

Safety and UX rules:
- Do not label the author as dishonest.
- Do not treat opinions, predictions, jokes, or personal experience as false facts.
- Separate checkable factual claims from interpretation.
- If reliable sources are missing or conflict, say so and use "insufficient_context" or "mixed".
- Keep the answer concise and cautious.
- Write all visible text in ${language}.

Allowed verdict values: "supported", "likely", "mixed", "unsupported", "insufficient_context".
Allowed confidence values: "low", "medium", "high".

Return only valid JSON in this exact shape:
{
  "verdict": "mixed",
  "confidence": "medium",
  "summary": "2-4 sentence cautious summary",
  "claims": [
    {
      "text": "specific claim from the post",
      "assessment": "supported",
      "explanation": "short explanation with source-aware nuance",
      "sourceIds": []
    }
  ],
  "limitations": [
    "short limitation or disclaimer"
  ],
  "searchQueries": [
    "query used or useful to verify"
  ]
}

Post:
${input.text}`
}

function extractGeminiText(response: GeminiResponse) {
  return response.candidates
    ?.flatMap((candidate) => candidate.content?.parts ?? [])
    .map((part) => part.text)
    .filter((text): text is string => Boolean(text))
    .join('\n')
    .trim() ?? ''
}

function parseGeminiJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
    const jsonText = fenced?.[1] ?? text.match(/\{[\s\S]*\}/)?.[0]
    if (!jsonText) {
      throw new AiGenerationError('AI returned an invalid fact-check response')
    }

    return JSON.parse(jsonText)
  }
}

function getGroundingMetadata(response: GeminiResponse): GeminiGroundingMetadata {
  const candidate = response.candidates?.[0]
  return candidate?.groundingMetadata ?? candidate?.grounding_metadata ?? {}
}

function extractGroundingSources(response: GeminiResponse): FactCheckSource[] {
  const metadata = getGroundingMetadata(response)
  const chunks = metadata.groundingChunks ?? metadata.grounding_chunks ?? []
  const seenUrls = new Set<string>()
  const sources: FactCheckSource[] = []

  for (const chunk of chunks) {
    const url = chunk.web?.uri?.trim()
    if (!url || seenUrls.has(url)) {
      continue
    }

    let hostname: string
    try {
      hostname = new URL(url).hostname
    } catch {
      continue
    }

    sources.push({
      id: `s${sources.length + 1}`,
      title: chunk.web?.title?.trim() || hostname,
      url,
    })
    seenUrls.add(url)

    if (sources.length >= 6) {
      break
    }
  }

  return sources
}

function extractSearchQueries(response: GeminiResponse) {
  const queries = getGroundingMetadata(response).webSearchQueries
  return Array.isArray(queries)
    ? queries.filter((query): query is string => typeof query === 'string' && query.trim().length > 0).slice(0, 5)
    : undefined
}

export function buildGeminiFactCheckRequestBody(input: NormalizedFactCheckInput, config: AiConfig) {
  return {
    contents: [{
      role: 'user',
      parts: [{ text: buildFactCheckPrompt(input) }],
    }],
    tools: [{
      google_search: {},
    }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: config.factCheckMaxOutputTokens,
    },
  }
}

function parseGeminiResponseBody(raw: string): GeminiResponse {
  if (!raw) {
    return {}
  }

  try {
    return JSON.parse(raw) as GeminiResponse
  } catch {
    return {}
  }
}

function isNetworkFailure(error: unknown) {
  if (!(error instanceof Error)) {
    return false
  }

  const cause = (error as Error & { cause?: unknown }).cause
  const causeMessage = cause instanceof Error ? cause.message : ''
  const causeCode = typeof cause === 'object' && cause && 'code' in cause
    ? String((cause as { code?: unknown }).code)
    : ''
  const message = `${error.message} ${causeMessage} ${causeCode}`

  return [
    'fetch failed',
    'Connect Timeout',
    'CONNECT_TIMEOUT',
    'UND_ERR_CONNECT_TIMEOUT',
    'ENOTFOUND',
    'ETIMEDOUT',
    'ECONNRESET',
    'EAI_AGAIN',
  ].some((token) => message.includes(token))
}

async function callGeminiFactCheck(
  input: NormalizedFactCheckInput,
  config: AiConfig,
): Promise<FactCheckResponse> {
  if (!config.geminiApiKey) {
    throw new AiUnavailableError('Gemini API key is not configured')
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs)

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${config.factCheckModel}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': config.geminiApiKey,
        },
        body: JSON.stringify(buildGeminiFactCheckRequestBody(input, config)),
        signal: controller.signal,
      },
    )

    const raw = await response.text()
    const data = parseGeminiResponseBody(raw)

    if (!response.ok) {
      throw new AiGenerationError(data.error?.message ?? 'Gemini fact-check request failed')
    }

    const generatedText = extractGeminiText(data)
    if (!generatedText) {
      throw new AiGenerationError('AI did not return fact-check text')
    }

    const groundingSources = extractGroundingSources(data)
    const result = sanitizeFactCheckResponse(parseGeminiJson(generatedText), groundingSources)
    const searchQueries = result.searchQueries?.length ? result.searchQueries : extractSearchQueries(data)

    return {
      ...result,
      searchQueries,
    }
  } catch (error) {
    if (error instanceof AiGenerationError || error instanceof AiUnavailableError) {
      throw error
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new AiProviderNetworkError('AI provider request timed out')
    }

    if (isNetworkFailure(error)) {
      throw new AiProviderNetworkError('AI provider is unreachable from this server')
    }

    throw new AiGenerationError(error instanceof Error ? error.message : 'AI fact-check request failed')
  } finally {
    clearTimeout(timeout)
  }
}

export function createFactCheckCacheHash(input: NormalizedFactCheckInput, config: AiConfig) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({
      version: 1,
      provider: config.provider,
      model: config.factCheckModel,
      input,
    }))
    .digest('hex')
}

export async function generateFactCheck(
  rawInput: Parameters<typeof normalizeFactCheckInput>[0],
  config = getAiConfig(),
) {
  if (!config.enabled) {
    throw new AiUnavailableError('AI features are disabled')
  }

  const input = normalizeFactCheckInput(rawInput)

  switch (config.provider) {
    case 'gemini':
      return callGeminiFactCheck(input, config)
    default:
      throw new AiUnavailableError(`Unsupported AI provider: ${config.provider}`)
  }
}

export { normalizeFactCheckInput }
