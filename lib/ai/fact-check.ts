export const FACT_CHECK_API_PATH = '/api/ai/fact-check'

export const FACT_CHECK_TEXT_MAX_LENGTH = 4_000
export const FACT_CHECK_POST_ID_MAX_LENGTH = 128

export const FACT_CHECK_VERDICTS = [
  'supported',
  'likely',
  'mixed',
  'unsupported',
  'insufficient_context',
] as const

export const FACT_CHECK_CONFIDENCE_LEVELS = ['low', 'medium', 'high'] as const

export type FactCheckLocale = 'en' | 'ru'
export type FactCheckVerdict = (typeof FACT_CHECK_VERDICTS)[number]
export type FactCheckConfidence = (typeof FACT_CHECK_CONFIDENCE_LEVELS)[number]

export type FactCheckRequest = {
  postId?: string | null
  text: string
  locale?: FactCheckLocale
}

export type FactCheckSource = {
  id: string
  title: string
  url: string
}

export type FactCheckClaim = {
  id: string
  text: string
  assessment: FactCheckVerdict
  explanation: string
  sourceIds: string[]
}

export type FactCheckResponse = {
  verdict: FactCheckVerdict
  confidence: FactCheckConfidence
  summary: string
  claims: FactCheckClaim[]
  sources: FactCheckSource[]
  limitations: string[]
  searchQueries?: string[]
  checkedAt: string
  cached?: boolean
}

export type NormalizedFactCheckInput = {
  postId: string | null
  text: string
  locale: FactCheckLocale
}

export class FactCheckInputError extends Error {
  status = 400

  constructor(message: string) {
    super(message)
    this.name = 'FactCheckInputError'
  }
}

function trimToLimit(value: string, limit: number) {
  return value.trim().replace(/\s+/g, ' ').slice(0, limit).trim()
}

function isVerdict(value: unknown): value is FactCheckVerdict {
  return typeof value === 'string' && FACT_CHECK_VERDICTS.includes(value as FactCheckVerdict)
}

function isConfidence(value: unknown): value is FactCheckConfidence {
  return typeof value === 'string' && FACT_CHECK_CONFIDENCE_LEVELS.includes(value as FactCheckConfidence)
}

function normalizeSourceId(value: unknown, fallbackIndex: number) {
  const raw = typeof value === 'string' || typeof value === 'number'
    ? String(value).trim()
    : ''

  return raw || `s${fallbackIndex + 1}`
}

export function normalizeFactCheckInput(input: FactCheckRequest): NormalizedFactCheckInput {
  const text = trimToLimit(input.text ?? '', FACT_CHECK_TEXT_MAX_LENGTH)
  if (text.length < 12) {
    throw new FactCheckInputError('Post text is too short to fact check')
  }

  const postId = trimToLimit(input.postId ?? '', FACT_CHECK_POST_ID_MAX_LENGTH) || null

  return {
    postId,
    text,
    locale: input.locale === 'en' ? 'en' : 'ru',
  }
}

export function sanitizeFactCheckSources(value: unknown): FactCheckSource[] {
  if (!Array.isArray(value)) {
    return []
  }

  const seenUrls = new Set<string>()
  const sources: FactCheckSource[] = []

  for (const item of value) {
    if (!item || typeof item !== 'object') {
      continue
    }

    const record = item as Record<string, unknown>
    const rawUrl = typeof record.url === 'string'
      ? record.url
      : typeof record.uri === 'string'
        ? record.uri
        : ''
    const url = rawUrl.trim()
    if (!url || seenUrls.has(url)) {
      continue
    }

    let hostname: string
    try {
      hostname = new URL(url).hostname
    } catch {
      continue
    }

    const title = trimToLimit(typeof record.title === 'string' ? record.title : '', 120)
    sources.push({
      id: normalizeSourceId(record.id, sources.length),
      title: title || hostname,
      url,
    })
    seenUrls.add(url)

    if (sources.length >= 6) {
      break
    }
  }

  return sources
}

export function sanitizeFactCheckResponse(
  value: unknown,
  fallbackSources: FactCheckSource[],
  checkedAt = new Date().toISOString(),
): FactCheckResponse {
  const record = value && typeof value === 'object'
    ? value as Record<string, unknown>
    : {}

  const sources = sanitizeFactCheckSources(record.sources)
  const usableSources = sources.length > 0 ? sources : fallbackSources
  const sourceIds = new Set(usableSources.map((source) => source.id))
  const rawClaims = Array.isArray(record.claims) ? record.claims : []
  const claims: FactCheckClaim[] = []

  for (const item of rawClaims) {
    if (!item || typeof item !== 'object') {
      continue
    }

    const claim = item as Record<string, unknown>
    const text = trimToLimit(typeof claim.text === 'string' ? claim.text : '', 240)
    const explanation = trimToLimit(typeof claim.explanation === 'string' ? claim.explanation : '', 360)
    if (!text || !explanation) {
      continue
    }

    const rawSourceIds = Array.isArray(claim.sourceIds)
      ? claim.sourceIds
      : Array.isArray(claim.source_ids)
        ? claim.source_ids
        : []

    claims.push({
      id: `c${claims.length + 1}`,
      text,
      assessment: isVerdict(claim.assessment) ? claim.assessment : 'insufficient_context',
      explanation,
      sourceIds: rawSourceIds
        .map((id) => String(id))
        .filter((id) => sourceIds.has(id))
        .slice(0, 3),
    })

    if (claims.length >= 4) {
      break
    }
  }

  const limitations = Array.isArray(record.limitations)
    ? record.limitations
      .map((item) => trimToLimit(typeof item === 'string' ? item : '', 180))
      .filter(Boolean)
      .slice(0, 3)
    : []

  const searchQueries = Array.isArray(record.searchQueries)
    ? record.searchQueries
      .map((item) => trimToLimit(typeof item === 'string' ? item : '', 120))
      .filter(Boolean)
      .slice(0, 5)
    : undefined

  const summary = trimToLimit(typeof record.summary === 'string' ? record.summary : '', 520)
  const verdict = isVerdict(record.verdict) ? record.verdict : 'insufficient_context'
  const confidence = isConfidence(record.confidence) ? record.confidence : 'low'

  return {
    verdict,
    confidence,
    summary: summary || (verdict === 'insufficient_context'
      ? 'There is not enough reliable context to check this post.'
      : 'Fact check completed. Review the sources before making a conclusion.'),
    claims,
    sources: usableSources,
    limitations: limitations.length > 0 ? limitations : [
      'AI can miss context or misread sources. Treat this as a starting point, not a final moderation decision.',
    ],
    searchQueries,
    checkedAt,
  }
}
