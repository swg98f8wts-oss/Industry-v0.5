export function normalizeSearchQuery(value: string | null | undefined) {
  return (value ?? '').trim().replace(/\s+/g, ' ')
}

export function normalizeSearchQueryLower(value: string | null | undefined) {
  return normalizeSearchQuery(value).toLowerCase()
}
