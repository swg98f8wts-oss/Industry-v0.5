import type { AiConfig } from '@/lib/server/ai/config'

export type ShareInsightPageContext = {
  url: string
  title: string
  description: string
  text: string
  fetched: boolean
}

const TAG_BLOCK_PATTERN = /<(script|style|svg|canvas|iframe|noscript|template)\b[\s\S]*?<\/\1>/gi
const COMMENT_PATTERN = /<!--[\s\S]*?-->/g
const TITLE_PATTERN = /<title\b[^>]*>([\s\S]*?)<\/title>/i
const META_PATTERN = /<meta\b[^>]*>/gi
const CONTENT_ATTR_PATTERN = /\bcontent\s*=\s*(["'])([\s\S]*?)\1/i
const NAME_ATTR_PATTERN = /\b(?:name|property)\s*=\s*(["'])([\s\S]*?)\1/i
const TEXT_BLOCK_PATTERN = /<(h1|h2|h3|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi
const TAG_PATTERN = /<[^>]+>/g
const WHITESPACE_PATTERN = /\s+/g

function decodeHtmlEntities(value: string) {
  return value
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
}

function normalizeText(value: string) {
  return decodeHtmlEntities(value.replace(TAG_PATTERN, ' '))
    .replace(WHITESPACE_PATTERN, ' ')
    .trim()
}

function extractTitle(html: string) {
  const metaTitle = extractMeta(html, ['og:title', 'twitter:title'])
  if (metaTitle) {
    return metaTitle
  }

  const match = html.match(TITLE_PATTERN)
  return match?.[1] ? normalizeText(match[1]) : ''
}

function extractMeta(html: string, names: string[]) {
  const wanted = new Set(names.map((name) => name.toLowerCase()))
  const tags = html.match(META_PATTERN) ?? []

  for (const tag of tags) {
    const name = tag.match(NAME_ATTR_PATTERN)?.[2]?.toLowerCase()
    if (!name || !wanted.has(name)) {
      continue
    }

    const content = tag.match(CONTENT_ATTR_PATTERN)?.[2]
    if (content) {
      return normalizeText(content)
    }
  }

  return ''
}

function extractReadableText(html: string, maxChars: number) {
  const cleaned = html
    .replace(COMMENT_PATTERN, ' ')
    .replace(TAG_BLOCK_PATTERN, ' ')
  const chunks: string[] = []

  for (const match of cleaned.matchAll(TEXT_BLOCK_PATTERN)) {
    const text = normalizeText(match[2] ?? '')
    if (text.length < 24) {
      continue
    }

    chunks.push(text)
    if (chunks.join('\n').length >= maxChars) {
      break
    }
  }

  return chunks.join('\n').slice(0, maxChars).trim()
}

async function readLimitedResponseText(response: Response, maxBytes: number) {
  const reader = response.body?.getReader()
  if (!reader) {
    return response.text()
  }

  const chunks: Uint8Array[] = []
  let total = 0

  while (total < maxBytes) {
    const { done, value } = await reader.read()
    if (done || !value) {
      break
    }

    chunks.push(value)
    total += value.byteLength
  }

  try {
    await reader.cancel()
  } catch {
    // The response body may already be closed; nothing to clean up.
  }

  return new TextDecoder().decode(Buffer.concat(chunks, Math.min(total, maxBytes)))
}

export function extractShareInsightPageContextFromHtml(
  url: string,
  html: string,
  config: Pick<AiConfig, 'shareInsightUrlTextMaxChars'>,
): ShareInsightPageContext {
  return {
    url,
    title: extractTitle(html),
    description: extractMeta(html, ['description', 'og:description', 'twitter:description']),
    text: extractReadableText(html, config.shareInsightUrlTextMaxChars),
    fetched: true,
  }
}

export async function fetchShareInsightPageContext(
  url: string | null,
  config: Pick<
    AiConfig,
    | 'shareInsightUrlFetchEnabled'
    | 'shareInsightUrlFetchTimeoutMs'
    | 'shareInsightUrlFetchMaxBytes'
    | 'shareInsightUrlTextMaxChars'
  >,
): Promise<ShareInsightPageContext | null> {
  if (!url || !config.shareInsightUrlFetchEnabled) {
    return null
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), config.shareInsightUrlFetchTimeoutMs)

  try {
    const response = await fetch(url, {
      headers: {
        Accept: 'text/html,application/xhtml+xml;q=0.9,text/plain;q=0.8,*/*;q=0.1',
        'User-Agent': 'IndustryShareInsight/1.0',
      },
      redirect: 'follow',
      signal: controller.signal,
    })

    if (!response.ok) {
      return null
    }

    const contentType = response.headers.get('content-type')?.toLowerCase() ?? ''
    if (
      contentType
      && !contentType.includes('text/html')
      && !contentType.includes('application/xhtml')
      && !contentType.includes('text/plain')
    ) {
      return null
    }

    const html = await readLimitedResponseText(response, config.shareInsightUrlFetchMaxBytes)
    const context = extractShareInsightPageContextFromHtml(response.url || url, html, config)

    if (!context.title && !context.description && !context.text) {
      return null
    }

    return context
  } catch (error) {
    if (error instanceof Error && error.name !== 'AbortError') {
      console.warn('Share insight URL context fetch failed:', error.message)
    }
    return null
  } finally {
    clearTimeout(timeout)
  }
}
