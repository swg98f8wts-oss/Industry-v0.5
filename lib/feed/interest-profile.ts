import postgres from 'postgres'
import { toInt } from '@/lib/normalize'
import { computeImplicitAffinityBoost } from '@/lib/feed/ranking'
import type { ViewerImplicitAuthorSignals } from '@/lib/feed/types'

type Db = ReturnType<typeof postgres>

type ImplicitAuthorSignalRow = {
  author_id: string
  impressions: number | string
  view_2s_count: number | string
  view_5s_count: number | string
  open_comments_count: number | string
  open_profile_count: number | string
  open_post_count: number | string
  hide_post_count: number | string
  last_interacted_at: string | null
}

type TagSourceRow = {
  post_id: string
  base_weight: number
  created_at: string
}

const INTEREST_PROFILE_LOOKBACK_DAYS = 30
const RECENT_INTEREST_BOOST_DAYS = 7
const INTEREST_PROFILE_TAG_LIMIT = 8
const INTEREST_PROFILE_TAG_LIKE_LIMIT = 25
const INTEREST_PROFILE_TAG_COMMENT_LIMIT = 15
const INTEREST_PROFILE_TAG_REPOST_LIMIT = 15
const INTEREST_PROFILE_TAG_BOOKMARK_LIMIT = 20

function subtractDays(timestamp: string, days: number) {
  const date = new Date(timestamp)
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString()
}

function roundScore(value: number) {
  return Math.round(value * 1000) / 1000
}

function createEmptyViewerImplicitAuthorSignals(): ViewerImplicitAuthorSignals {
  return {
    impressions: 0,
    view2s: 0,
    view5s: 0,
    openComments: 0,
    openProfile: 0,
    openPost: 0,
    hidePost: 0,
  }
}

function getRecencyMultiplier(lastInteractedAt: string | null, snapshotAt: string) {
  if (!lastInteractedAt) {
    return 1
  }

  const ageMs = Math.max(0, new Date(snapshotAt).getTime() - new Date(lastInteractedAt).getTime())
  const ageDays = ageMs / (1000 * 60 * 60 * 24)

  if (ageDays <= RECENT_INTEREST_BOOST_DAYS) {
    return 1.2
  }

  if (ageDays <= RECENT_INTEREST_BOOST_DAYS * 2) {
    return 1.1
  }

  return 1
}

async function loadImplicitAuthorSignals(
  db: Db,
  {
    userId,
    authorIds,
    snapshotAt,
  }: {
    userId: string
    authorIds: string[]
    snapshotAt: string
  },
) {
  if (authorIds.length === 0) {
    return []
  }

  const lookbackStart = subtractDays(snapshotAt, INTEREST_PROFILE_LOOKBACK_DAYS)
  const rows = await db<ImplicitAuthorSignalRow[]>`
    SELECT p.user_id as author_id,
           COUNT(*) FILTER (WHERE pe.event_type = 'impression') as impressions,
           COUNT(*) FILTER (WHERE pe.event_type = 'view_2s') as view_2s_count,
           COUNT(*) FILTER (WHERE pe.event_type = 'view_5s') as view_5s_count,
           COUNT(*) FILTER (WHERE pe.event_type = 'open_comments') as open_comments_count,
           COUNT(*) FILTER (WHERE pe.event_type = 'open_profile') as open_profile_count,
           COUNT(*) FILTER (WHERE pe.event_type = 'open_post') as open_post_count,
           COUNT(*) FILTER (WHERE pe.event_type = 'hide_post') as hide_post_count,
           MAX(pe.created_at) as last_interacted_at
    FROM post_events pe
    JOIN posts p ON p.id = pe.post_id
    WHERE pe.user_id = ${userId}
      AND pe.created_at >= ${lookbackStart}
      AND pe.created_at <= ${snapshotAt}
      AND p.community_id IS NULL
      AND p.moderation_status = 'visible'
      AND p.user_id IN ${db(authorIds)}
      AND pe.event_type IN ${db([
        'impression',
        'view_2s',
        'view_5s',
        'open_comments',
        'open_profile',
        'open_post',
        'hide_post',
      ])}
    GROUP BY p.user_id
  `

  return rows.map((row) => ({
    authorId: row.author_id,
    signals: {
      impressions: toInt(row.impressions),
      view2s: toInt(row.view_2s_count),
      view5s: toInt(row.view_5s_count),
      openComments: toInt(row.open_comments_count),
      openProfile: toInt(row.open_profile_count),
      openPost: toInt(row.open_post_count),
      hidePost: toInt(row.hide_post_count),
    },
    lastInteractedAt: row.last_interacted_at,
  }))
}

async function loadRecentTagSourceRows(
  db: Db,
  {
    userId,
    snapshotAt,
  }: {
    userId: string
    snapshotAt: string
  },
) {
  const lookbackStart = subtractDays(snapshotAt, INTEREST_PROFILE_LOOKBACK_DAYS)
  return db<TagSourceRow[]>`
    WITH recent_likes AS (
      SELECT l.post_id, l.created_at
      FROM likes l
      JOIN posts p ON p.id = l.post_id
      WHERE l.user_id = ${userId}
        AND l.created_at >= ${lookbackStart}
        AND l.created_at <= ${snapshotAt}
        AND p.community_id IS NULL
        AND p.moderation_status = 'visible'
      ORDER BY l.created_at DESC
      LIMIT ${INTEREST_PROFILE_TAG_LIKE_LIMIT}
    ),
    recent_comments AS (
      SELECT c.post_id, c.created_at
      FROM comments c
      JOIN posts p ON p.id = c.post_id
      WHERE c.user_id = ${userId}
        AND c.created_at >= ${lookbackStart}
        AND c.created_at <= ${snapshotAt}
        AND p.community_id IS NULL
        AND p.moderation_status = 'visible'
      ORDER BY c.created_at DESC
      LIMIT ${INTEREST_PROFILE_TAG_COMMENT_LIMIT}
    ),
    recent_reposts AS (
      SELECT r.post_id, r.created_at
      FROM reposts r
      JOIN posts p ON p.id = r.post_id
      WHERE r.user_id = ${userId}
        AND r.created_at >= ${lookbackStart}
        AND r.created_at <= ${snapshotAt}
        AND p.community_id IS NULL
        AND p.moderation_status = 'visible'
      ORDER BY r.created_at DESC
      LIMIT ${INTEREST_PROFILE_TAG_REPOST_LIMIT}
    ),
    recent_bookmarks AS (
      SELECT b.post_id, b.created_at
      FROM bookmarks b
      JOIN posts p ON p.id = b.post_id
      WHERE b.user_id = ${userId}
        AND b.created_at >= ${lookbackStart}
        AND b.created_at <= ${snapshotAt}
        AND p.community_id IS NULL
        AND p.moderation_status = 'visible'
      ORDER BY b.created_at DESC
      LIMIT ${INTEREST_PROFILE_TAG_BOOKMARK_LIMIT}
    )
    SELECT post_id, 1.8::float8 as base_weight, created_at
    FROM recent_likes

    UNION ALL

    SELECT post_id, 3.2::float8 as base_weight, created_at
    FROM recent_comments

    UNION ALL

    SELECT post_id, 2.6::float8 as base_weight, created_at
    FROM recent_reposts

    UNION ALL

    SELECT post_id, 3.6::float8 as base_weight, created_at
    FROM recent_bookmarks
  `
}

async function loadTagAffinityScores(
  db: Db,
  tagSourceRows: TagSourceRow[],
  snapshotAt: string,
) {
  if (tagSourceRows.length === 0) {
    return [] as Array<{ tag: string; score: number }>
  }

  const recentBoostStart = subtractDays(snapshotAt, RECENT_INTEREST_BOOST_DAYS)
  const postIds = [...new Set(tagSourceRows.map((row) => row.post_id))]
  const tagRows = await db<{ post_id: string; tag: string }[]>`
    SELECT post_id, tag
    FROM post_tags
    WHERE post_id IN ${db(postIds)}
    ORDER BY tag ASC
  `

  const tagsByPostId = new Map<string, string[]>()
  for (const row of tagRows) {
    const existing = tagsByPostId.get(row.post_id) ?? []
    existing.push(row.tag)
    tagsByPostId.set(row.post_id, existing)
  }

  const scores = new Map<string, number>()
  for (const row of tagSourceRows) {
    const tags = tagsByPostId.get(row.post_id) ?? []
    const recencyWeight = row.created_at >= recentBoostStart ? 1.2 : 1

    for (const tag of tags) {
      scores.set(tag, (scores.get(tag) ?? 0) + row.base_weight * recencyWeight)
    }
  }

  return [...scores.entries()]
    .map(([tag, score]) => ({ tag, score: roundScore(score) }))
    .sort((left, right) => {
      if (left.score !== right.score) {
        return right.score - left.score
      }

      return left.tag.localeCompare(right.tag)
    })
    .slice(0, INTEREST_PROFILE_TAG_LIMIT)
}

export interface ViewerInterestProfile {
  implicitAuthorSignals: Map<string, ViewerImplicitAuthorSignals>
  authorInterestScores: Map<string, number>
  tagAffinityScores: Map<string, number>
  topTags: string[]
}

export interface ViewerAuthorInterestProfile {
  implicitAuthorSignals: Map<string, ViewerImplicitAuthorSignals>
  authorInterestScores: Map<string, number>
}

export interface ViewerTagInterestProfile {
  tagAffinityScores: Map<string, number>
  topTags: string[]
}

export function createEmptyViewerAuthorInterestProfile(): ViewerAuthorInterestProfile {
  return {
    implicitAuthorSignals: new Map<string, ViewerImplicitAuthorSignals>(),
    authorInterestScores: new Map<string, number>(),
  }
}

export function createEmptyViewerTagInterestProfile(): ViewerTagInterestProfile {
  return {
    tagAffinityScores: new Map<string, number>(),
    topTags: [],
  }
}

export function createEmptyViewerInterestProfile(): ViewerInterestProfile {
  return {
    ...createEmptyViewerAuthorInterestProfile(),
    ...createEmptyViewerTagInterestProfile(),
  }
}

export async function loadViewerAuthorInterestProfile(
  db: Db,
  {
    userId,
    authorIds = [],
    snapshotAt,
  }: {
    userId: string | null
    authorIds?: string[]
    snapshotAt: string
  },
) {
  if (!userId) {
    return createEmptyViewerAuthorInterestProfile()
  }

  let implicitRows: Array<{
    authorId: string
    signals: ViewerImplicitAuthorSignals
    lastInteractedAt: string | null
  }> = []

  try {
    implicitRows = await loadImplicitAuthorSignals(db, { userId, authorIds, snapshotAt })
  } catch (error) {
    console.error('For You implicit author profile load error:', error)
  }

  const implicitAuthorSignals = new Map<string, ViewerImplicitAuthorSignals>()
  const authorInterestScores = new Map<string, number>()
  const lastImplicitInteractionByAuthor = new Map<string, string | null>()

  for (const row of implicitRows) {
    implicitAuthorSignals.set(row.authorId, row.signals)
    lastImplicitInteractionByAuthor.set(row.authorId, row.lastInteractedAt)
  }

  for (const authorId of implicitAuthorSignals.keys()) {
    const implicitSignals = implicitAuthorSignals.get(authorId) ?? createEmptyViewerImplicitAuthorSignals()
    const lastImplicitAt = lastImplicitInteractionByAuthor.get(authorId) ?? null
    const baseScore = computeImplicitAffinityBoost(implicitSignals)
    const recencyMultiplier = getRecencyMultiplier(lastImplicitAt, snapshotAt)
    const finalScore = roundScore(baseScore * recencyMultiplier)

    if (finalScore > 0) {
      authorInterestScores.set(authorId, finalScore)
    }
  }

  return {
    implicitAuthorSignals,
    authorInterestScores,
  }
}

export async function loadViewerTagInterestProfile(
  db: Db,
  {
    userId,
    snapshotAt,
  }: {
    userId: string | null
    snapshotAt: string
  },
) {
  if (!userId) {
    return createEmptyViewerTagInterestProfile()
  }

  let tagSourceRows: TagSourceRow[] = []
  let tagRows: Array<{ tag: string; score: number }> = []

  try {
    tagSourceRows = await loadRecentTagSourceRows(db, { userId, snapshotAt })
  } catch (error) {
    console.error('For You tag source load error:', error)
  }

  try {
    tagRows = await loadTagAffinityScores(db, tagSourceRows, snapshotAt)
  } catch (error) {
    console.error('For You tag affinity load error:', error)
  }

  const tagAffinityScores = new Map<string, number>()
  for (const row of tagRows) {
    tagAffinityScores.set(row.tag, row.score)
  }

  return {
    tagAffinityScores,
    topTags: tagRows.map((row) => row.tag),
  }
}

export async function loadViewerInterestProfile(
  db: Db,
  {
    userId,
    authorIds = [],
    snapshotAt,
  }: {
    userId: string | null
    authorIds?: string[]
    snapshotAt: string
  },
) {
  if (!userId) {
    return createEmptyViewerInterestProfile()
  }

  const authorProfile = await loadViewerAuthorInterestProfile(db, {
    userId,
    authorIds,
    snapshotAt,
  })
  const tagProfile = await loadViewerTagInterestProfile(db, {
    userId,
    snapshotAt,
  })

  return {
    ...authorProfile,
    ...tagProfile,
  }
}
