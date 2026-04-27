import crypto from 'node:crypto'
import {
  normalizeShareInsightInput,
  sanitizeShareInsightVariants,
  type NormalizedShareInsightInput,
  type ShareInsightResponse,
  type ShareInsightUrlContext,
} from '@/lib/ai/share-insight'
import { getAiConfig, type AiConfig } from '@/lib/server/ai/config'
import type { ShareInsightPageContext } from '@/lib/server/ai/url-context'

type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string
      }>
    }
    url_context_metadata?: {
      url_metadata?: Array<{
        retrieved_url?: string
        url_retrieval_status?: string
      }>
    }
    urlContextMetadata?: {
      urlMetadata?: Array<{
        retrievedUrl?: string
        urlRetrievalStatus?: string
      }>
    }
  }>
  error?: {
    message?: string
    status?: string
  }
}

type GeminiShareInsightPayload = {
  variants?: unknown
}

export class AiUnavailableError extends Error {
  status = 503

  constructor(message: string) {
    super(message)
    this.name = 'AiUnavailableError'
  }
}

export class AiGenerationError extends Error {
  status = 502

  constructor(message: string) {
    super(message)
    this.name = 'AiGenerationError'
  }
}

export class AiProviderNetworkError extends Error {
  status = 503

  constructor(message: string) {
    super(message)
    this.name = 'AiProviderNetworkError'
  }
}

function localeName(locale: NormalizedShareInsightInput['locale']) {
  return locale === 'ru' ? 'Russian' : 'English'
}

function buildShareInsightPrompt(
  input: NormalizedShareInsightInput,
  pageContext?: ShareInsightPageContext | null,
) {
  const language = localeName(input.locale)
  const sourceBlocks = [
    input.url ? `URL: ${input.url}` : '',
    pageContext ? [
      'Fetched page context (HTML text only; images and page assets were not fetched):',
      pageContext.title ? `Title: ${pageContext.title}` : '',
      pageContext.description ? `Description: ${pageContext.description}` : '',
      pageContext.text ? `Text excerpt:\n${pageContext.text}` : '',
    ].filter(Boolean).join('\n') : input.url ? [
      'Fetched page context: unavailable.',
      'Do not infer the topic from the URL alone. If the user provided no useful text, write neutral drafts that invite discussion of the shared link.',
    ].join('\n') : '',
    input.text ? `Shared text or user note:\n${input.text}` : '',
  ].filter(Boolean).join('\n\n')

  return `You are the Share-to-Insight drafting assistant for Industry, a professional social network.

Create 2-3 editable post drafts for the user. The user must remain the author: do not publish, do not pretend to be the user, and do not add facts that are not supported by the fetched page context or the user's note.

Write all visible text in ${language}. Keep each draft concise, natural, and suitable for a social feed. Avoid emojis, clickbait, invented numbers, excessive hashtags, and generic business/market framing unless the source is actually about business or markets.

Use a mix of these draft intents when useful:
- summary: concise takeaway
- audience_question: question for the audience
- market_compare: compare with the market or industry context
- risks: highlight risks or caveats
- thesis: a clear opinion/thesis post

Return only valid JSON in this exact shape:
{
  "variants": [
    {
      "intent": "summary",
      "title": "short label",
      "text": "editable post draft"
    }
  ]
}

Source:
${sourceBlocks}`
}

function extractGeminiText(response: GeminiResponse) {
  return response.candidates
    ?.flatMap((candidate) => candidate.content?.parts ?? [])
    .map((part) => part.text)
    .filter((text): text is string => Boolean(text))
    .join('\n')
    .trim() ?? ''
}

function extractUrlContext(response: GeminiResponse): ShareInsightUrlContext[] | undefined {
  const candidate = response.candidates?.[0]
  const snakeMetadata = candidate?.url_context_metadata?.url_metadata?.map((item) => ({
    url: item.retrieved_url ?? '',
    status: item.url_retrieval_status ?? 'unknown',
  })) ?? []
  const camelMetadata = candidate?.urlContextMetadata?.urlMetadata?.map((item) => ({
    url: item.retrievedUrl ?? '',
    status: item.urlRetrievalStatus ?? 'unknown',
  })) ?? []
  const metadata = [...snakeMetadata, ...camelMetadata].filter((item) => item.url)

  return metadata.length > 0 ? metadata : undefined
}

function parseGeminiJson(text: string): GeminiShareInsightPayload {
  try {
    return JSON.parse(text) as GeminiShareInsightPayload
  } catch {
    const match = text.match(/\{[\s\S]*\}/)
    if (!match) {
      throw new AiGenerationError('AI returned an invalid draft response')
    }

    return JSON.parse(match[0]) as GeminiShareInsightPayload
  }
}

export function buildGeminiShareInsightRequestBody(
  input: NormalizedShareInsightInput,
  config: AiConfig,
  pageContext?: ShareInsightPageContext | null,
) {
  return {
    contents: [{
      role: 'user',
      parts: [{ text: buildShareInsightPrompt(input, pageContext) }],
    }],
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: config.shareInsightMaxOutputTokens,
      responseMimeType: 'application/json',
    },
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

async function callGeminiShareInsight(
  input: NormalizedShareInsightInput,
  config: AiConfig,
  pageContext?: ShareInsightPageContext | null,
): Promise<ShareInsightResponse> {
  if (!config.geminiApiKey) {
    throw new AiUnavailableError('Gemini API key is not configured')
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs)

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${config.shareInsightModel}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': config.geminiApiKey,
        },
        body: JSON.stringify(buildGeminiShareInsightRequestBody(input, config, pageContext)),
        signal: controller.signal,
      },
    )

    const raw = await response.text()
    const data = raw ? JSON.parse(raw) as GeminiResponse : {}

    if (!response.ok) {
      throw new AiGenerationError(data.error?.message ?? 'Gemini request failed')
    }

    const generatedText = extractGeminiText(data)
    if (!generatedText) {
      throw new AiGenerationError('AI did not return draft text')
    }

    const payload = parseGeminiJson(generatedText)
    const variants = sanitizeShareInsightVariants(payload.variants)
    if (variants.length < 2) {
      throw new AiGenerationError('AI returned too few usable drafts')
    }

    return {
      variants,
      urlContext: pageContext
        ? [{ url: pageContext.url, status: 'fetched_html_text' }]
        : extractUrlContext(data),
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

    throw new AiGenerationError(error instanceof Error ? error.message : 'AI request failed')
  } finally {
    clearTimeout(timeout)
  }
}

export function createShareInsightCacheHash(
  input: NormalizedShareInsightInput,
  config: AiConfig,
  pageContext?: ShareInsightPageContext | null,
) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({
      version: 2,
      provider: config.provider,
      model: config.shareInsightModel,
      input,
      pageContext: pageContext ? {
        url: pageContext.url,
        title: pageContext.title,
        description: pageContext.description,
        text: pageContext.text,
      } : null,
    }))
    .digest('hex')
}

export async function generateShareInsightDrafts(
  rawInput: Parameters<typeof normalizeShareInsightInput>[0],
  config = getAiConfig(),
  pageContext?: ShareInsightPageContext | null,
) {
  if (!config.enabled) {
    throw new AiUnavailableError('AI features are disabled')
  }

  const input = normalizeShareInsightInput(rawInput)

  switch (config.provider) {
    case 'gemini':
      return callGeminiShareInsight(input, config, pageContext)
    default:
      throw new AiUnavailableError(`Unsupported AI provider: ${config.provider}`)
  }
}

export { normalizeShareInsightInput }
