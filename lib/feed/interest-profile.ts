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

type TagAffinityRow = {
  tag: string
  affinity_score: number | string
}

const INTEREST_PROFILE_LOOKBACK_DAYS = 30
const RECENT_INTEREST_BOOST_DAYS = 7
const INTEREST_PROFILE_TAG_LIMIT = 8
const INTEREST_PROFILE_DEEP_EVENT_LIMIT = 80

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
    snapshotAt,
  }: {
    userId: string
    snapshotAt: string
  },
) {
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
      AND p.user_id <> ${userId}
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

async function loadTagAffinityScores(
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
  const recentBoostStart = subtractDays(snapshotAt, RECENT_INTEREST_BOOST_DAYS)
  const rows = await db<TagAffinityRow[]>`
    WITH recent_deep_events AS (
      SELECT pe.post_id,
             pe.event_type,
             pe.created_at
      FROM post_events pe
      WHERE pe.user_id = ${userId}
        AND pe.created_at >= ${lookbackStart}
        AND pe.created_at <= ${snapshotAt}
        AND pe.event_type IN ${db(['view_5s', 'open_post', 'open_comments'])}
      ORDER BY pe.created_at DESC
      LIMIT ${INTEREST_PROFILE_DEEP_EVENT_LIMIT}
    )
    SELECT pt.tag,
           SUM(
             CASE recent_deep_events.event_type
               WHEN 'view_5s' THEN 1.8
               WHEN 'open_post' THEN 2.1
               WHEN 'open_comments' THEN 3.2
               ELSE 0
             END *
             CASE
               WHEN recent_deep_events.created_at >= ${recentBoostStart} THEN 1.2
               ELSE 1
             END
           ) as affinity_score
    FROM recent_deep_events
    JOIN post_tags pt ON pt.post_id = recent_deep_events.post_id
    GROUP BY pt.tag
    ORDER BY affinity_score DESC, pt.tag ASC
    LIMIT ${INTEREST_PROFILE_TAG_LIMIT}
  `

  return rows.map((row) => ({
    tag: row.tag,
    score: roundScore(toInt(row.affinity_score)),
  }))
}

export interface ViewerInterestProfile {
  implicitAuthorSignals: Map<string, ViewerImplicitAuthorSignals>
  authorInterestScores: Map<string, number>
  tagAffinityScores: Map<string, number>
  topTags: string[]
}

export function createEmptyViewerInterestProfile(): ViewerInterestProfile {
  return {
    implicitAuthorSignals: new Map<string, ViewerImplicitAuthorSignals>(),
    authorInterestScores: new Map<string, number>(),
    tagAffinityScores: new Map<string, number>(),
    topTags: [],
  }
}

export async function loadViewerInterestProfile(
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
    return createEmptyViewerInterestProfile()
  }

  let implicitRows: Array<{
    authorId: string
    signals: ViewerImplicitAuthorSignals
    lastInteractedAt: string | null
  }> = []
  let tagRows: Array<{ tag: string; score: number }> = []

  try {
    implicitRows = await loadImplicitAuthorSignals(db, { userId, snapshotAt })
  } catch (error) {
    console.error('For You implicit author profile load error:', error)
  }

  try {
    tagRows = await loadTagAffinityScores(db, { userId, snapshotAt })
  } catch (error) {
    console.error('For You tag affinity load error:', error)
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

  const tagAffinityScores = new Map<string, number>()
  for (const row of tagRows) {
    tagAffinityScores.set(row.tag, row.score)
  }

  return {
    implicitAuthorSignals,
    authorInterestScores,
    tagAffinityScores,
    topTags: tagRows.map((row) => row.tag),
  }
}
