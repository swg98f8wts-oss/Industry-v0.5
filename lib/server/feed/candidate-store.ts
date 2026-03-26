import type { CandidateBucket } from '@/lib/feed/types'
import { cacheKeys } from '@/lib/server/cache/keys'
import {
  cacheDelete,
  cacheGet,
  cacheIncrement,
  cacheSet,
} from '@/lib/server/cache/service'
import { getFeedPrecomputeConfig, isFeedPrecomputeEnabled } from '@/lib/server/feed/config'

export type PreparedForYouSource = 'followed' | 'popular' | 'similar' | 'fresh'

export type PreparedForYouCandidate = {
  id: string
  userId: string
  createdAt: string
  score: number
  primarySource: PreparedForYouSource
  bucketSources: CandidateBucket[]
}

export type PreparedForYouCandidateSet = {
  version: 1
  generatedAt: string
  snapshotAt: string
  userId: string | null
  candidates: PreparedForYouCandidate[]
}

type PreparedForYouPointer = {
  snapshotAt: string
}

function encodeSnapshotToken(snapshotAt: string) {
  return Buffer.from(snapshotAt, 'utf8').toString('base64url')
}

export function getForYouSnapshotToken(snapshotAt: string) {
  return encodeSnapshotToken(snapshotAt)
}

function getSnapshotKey(userId: string | null, snapshotAt: string) {
  return cacheKeys.feedForYouCandidatesSnapshot({
    userId,
    snapshotToken: encodeSnapshotToken(snapshotAt),
  })
}

export async function loadPreparedForYouCandidateSet(input: {
  userId: string | null
  snapshotAt?: string | null
}) {
  if (!isFeedPrecomputeEnabled()) {
    return null as PreparedForYouCandidateSet | null
  }

  const snapshotAt = input.snapshotAt ?? (
    await cacheGet<PreparedForYouPointer>(cacheKeys.feedForYouCandidatesLatest(input.userId))
  )?.snapshotAt

  if (!snapshotAt) {
    return null
  }

  return cacheGet<PreparedForYouCandidateSet>(getSnapshotKey(input.userId, snapshotAt))
}

export async function storePreparedForYouCandidateSet(candidateSet: PreparedForYouCandidateSet) {
  if (!isFeedPrecomputeEnabled()) {
    return
  }

  const ttlSeconds = getFeedPrecomputeConfig().candidateSetSeconds
  await cacheSet(
    getSnapshotKey(candidateSet.userId, candidateSet.snapshotAt),
    candidateSet,
    ttlSeconds,
  )
  await cacheSet(
    cacheKeys.feedForYouCandidatesLatest(candidateSet.userId),
    { snapshotAt: candidateSet.snapshotAt } satisfies PreparedForYouPointer,
    ttlSeconds,
  )
}

export async function tryAcquireForYouRecomputeLock(userId: string | null) {
  if (!isFeedPrecomputeEnabled()) {
    return false
  }

  const result = await cacheIncrement(
    cacheKeys.feedForYouRecomputeLock(userId),
    { ttlSeconds: getFeedPrecomputeConfig().recomputeLockSeconds },
  )

  return result?.value === 1
}

export async function releaseForYouRecomputeLock(userId: string | null) {
  if (!isFeedPrecomputeEnabled()) {
    return
  }

  await cacheDelete(cacheKeys.feedForYouRecomputeLock(userId))
}
