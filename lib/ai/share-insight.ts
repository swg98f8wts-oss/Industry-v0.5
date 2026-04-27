export const SHARE_INSIGHT_API_PATH = '/api/ai/share-insight'

export const SHARE_INSIGHT_TEXT_MAX_LENGTH = 8_000
export const SHARE_INSIGHT_URL_MAX_LENGTH = 2_048

export const SHARE_INSIGHT_INTENTS = [
  'summary',
  'audience_question',
  'market_compare',
  'risks',
  'thesis',
] as const

export type ShareInsightIntent = (typeof SHARE_INSIGHT_INTENTS)[number]
export type ShareInsightLocale = 'en' | 'ru'

export type ShareInsightRequest = {
  text?: string | null
  url?: string | null
  locale?: ShareInsightLocale
}

export type ShareInsightVariant = {
  id: string
  intent: ShareInsightIntent
  title: string
  text: string
}

export type ShareInsightUrlContext = {
  url: string
  status: string
}

export type ShareInsightResponse = {
  variants: ShareInsightVariant[]
  cached?: boolean
  urlContext?: ShareInsightUrlContext[]
}

export type NormalizedShareInsightInput = {
  text: string
  url: string | null
  locale: ShareInsightLocale
}

export class ShareInsightInputError extends Error {
  status = 400

  constructor(message: string) {
    super(message)
    this.name = 'ShareInsightInputError'
  }
}

const URL_CANDIDATE_PATTERN = /https?:\/\/[^\s<>"']+/i
const TRAILING_URL_PUNCTUATION_PATTERN = /[),.;:!?]+$/
const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^0\./,
  /^::1$/i,
  /^fc[0-9a-f]{2}:/i,
  /^fd[0-9a-f]{2}:/i,
  /^fe80:/i,
]

function trimToLimit(value: string, limit: number) {
  return value.trim().replace(/\s+/g, ' ').slice(0, limit).trim()
}

function isShareInsightIntent(value: unknown): value is ShareInsightIntent {
  return typeof value === 'string' && SHARE_INSIGHT_INTENTS.includes(value as ShareInsightIntent)
}

export function extractFirstHttpUrl(value: string) {
  const match = value.match(URL_CANDIDATE_PATTERN)
  if (!match) {
    return null
  }

  return match[0].replace(TRAILING_URL_PUNCTUATION_PATTERN, '')
}

export function normalizeShareInsightUrl(value: string | null | undefined) {
  const rawUrl = value?.trim()
  if (!rawUrl) {
    return null
  }

  if (rawUrl.length > SHARE_INSIGHT_URL_MAX_LENGTH) {
    throw new ShareInsightInputError('URL is too long')
  }

  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new ShareInsightInputError('Invalid URL')
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new ShareInsightInputError('Only http and https URLs are supported')
  }

  const hostname = parsed.hostname.toLowerCase()
  if (PRIVATE_HOST_PATTERNS.some((pattern) => pattern.test(hostname))) {
    throw new ShareInsightInputError('This URL cannot be processed')
  }

  parsed.hash = ''
  return parsed.toString()
}

export function normalizeShareInsightInput(input: ShareInsightRequest): NormalizedShareInsightInput {
  const text = trimToLimit(input.text ?? '', SHARE_INSIGHT_TEXT_MAX_LENGTH)
  const detectedUrl = text ? extractFirstHttpUrl(text) : null
  const url = normalizeShareInsightUrl(input.url || detectedUrl)
  const locale = input.locale === 'en' ? 'en' : 'ru'

  if (!text && !url) {
    throw new ShareInsightInputError('Share text or URL is required')
  }

  if (!url && text.length < 8) {
    throw new ShareInsightInputError('Share text is too short')
  }

  return {
    text,
    url,
    locale,
  }
}

export function sanitizeShareInsightVariants(value: unknown): ShareInsightVariant[] {
  if (!Array.isArray(value)) {
    return []
  }

  const seenTexts = new Set<string>()
  const variants: ShareInsightVariant[] = []

  for (const item of value) {
    if (!item || typeof item !== 'object') {
      continue
    }

    const record = item as Record<string, unknown>
    const text = trimToLimit(typeof record.text === 'string' ? record.text : '', 900)
    if (text.length < 12 || seenTexts.has(text.toLowerCase())) {
      continue
    }

    const title = trimToLimit(typeof record.title === 'string' ? record.title : '', 64)
    const intent = isShareInsightIntent(record.intent) ? record.intent : 'thesis'
    const id = `${intent}-${variants.length + 1}`

    variants.push({
      id,
      intent,
      title: title || text.slice(0, 48),
      text,
    })
    seenTexts.add(text.toLowerCase())

    if (variants.length >= 3) {
      break
    }
  }

  return variants
}
