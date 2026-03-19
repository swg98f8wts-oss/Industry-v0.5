const HASHTAG_REGEX = /(^|\s)#([^\s#.,!?;:()[\]{}]+)/gu
const COMPLETE_HASHTAG_REGEX = /(^|\s)#([^\s#.,!?;:()[\]{}]+)(?=\s)/gu

export function normalizeTag(tag: string) {
  return tag.trim().replace(/^#/, "").toLowerCase()
}

export function toDisplayTag(tag: string) {
  const normalized = normalizeTag(tag)
  return normalized ? `#${normalized}` : ""
}

export function extractHashtags(content: string) {
  const tags = new Set<string>()

  for (const match of content.matchAll(HASHTAG_REGEX)) {
    const raw = match[2]?.trim()
    const normalized = raw ? toDisplayTag(raw) : ""
    if (normalized) {
      tags.add(normalized)
    }
  }

  return [...tags].slice(0, 12)
}

export function consumeCompletedHashtags(content: string) {
  const extracted: string[] = []
  const stripped = content.replace(COMPLETE_HASHTAG_REGEX, (_, prefix: string, raw: string) => {
    const normalized = toDisplayTag(raw)
    if (normalized) {
      extracted.push(normalized)
    }
    return prefix
  })

  return {
    text: stripped.replace(/[ \t]{2,}/g, " ").replace(/^\s+/, ""),
    tags: [...new Set(extracted)].slice(0, 12),
  }
}
