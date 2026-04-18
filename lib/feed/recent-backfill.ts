export type RecentBackfillCandidate = {
  id: string
}

export function selectRecentBackfillCandidates<T extends RecentBackfillCandidate>(
  candidates: T[],
  existingIds: Iterable<string>,
  targetCount: number,
) {
  const seenIds = new Set(existingIds)

  if (seenIds.size >= targetCount) {
    return [] as T[]
  }

  const needed = targetCount - seenIds.size
  const selected: T[] = []

  for (const candidate of candidates) {
    if (seenIds.has(candidate.id)) {
      continue
    }

    selected.push(candidate)
    seenIds.add(candidate.id)

    if (selected.length >= needed) {
      break
    }
  }

  return selected
}
