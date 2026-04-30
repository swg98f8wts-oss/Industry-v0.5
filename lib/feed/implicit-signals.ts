import postgres from 'postgres'
import { toInt } from '@/lib/normalize'
import type { ViewerImplicitAuthorSignals } from '@/lib/feed/types'

type Db = ReturnType<typeof postgres>

type ViewerImplicitAuthorSignalRow = {
  author_id: string
  impressions: number | string
  view_2s_count: number | string
  view_5s_count: number | string
  open_comments_count: number | string
  open_profile_count: number | string
  open_post_count: number | string
  hide_post_count: number | string
}

const IMPLICIT_SIGNAL_LOOKBACK_DAYS = 30

const IMPLICIT_AUTHOR_EVENT_TYPES = [
  'impression',
  'view_2s',
  'view_5s',
  'open_comments',
  'open_profile',
  'open_post',
  'hide_post',
] as const

function subtractDays(timestamp: string, days: number) {
  const date = new Date(timestamp)
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString()
}

export function createEmptyViewerImplicitAuthorSignals(): ViewerImplicitAuthorSignals {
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

export async function loadViewerImplicitAuthorSignals(
  db: Db,
  {
    userId,
    authorIds,
    snapshotAt,
    lookbackDays = IMPLICIT_SIGNAL_LOOKBACK_DAYS,
  }: {
    userId: string | null
    authorIds: string[]
    snapshotAt: string
    lookbackDays?: number
  },
) {
  const signals = new Map<string, ViewerImplicitAuthorSignals>()

  if (!userId || authorIds.length === 0) {
    return signals
  }

  const uniqueAuthorIds = [...new Set(authorIds)]
  const lookbackStart = subtractDays(snapshotAt, lookbackDays)
  const rows = await db<ViewerImplicitAuthorSignalRow[]>`
    SELECT p.user_id as author_id,
           COUNT(*) FILTER (WHERE pe.event_type = 'impression') as impressions,
           COUNT(*) FILTER (WHERE pe.event_type = 'view_2s') as view_2s_count,
           COUNT(*) FILTER (WHERE pe.event_type = 'view_5s') as view_5s_count,
           COUNT(*) FILTER (WHERE pe.event_type = 'open_comments') as open_comments_count,
           COUNT(*) FILTER (WHERE pe.event_type = 'open_profile') as open_profile_count,
           COUNT(*) FILTER (WHERE pe.event_type = 'open_post') as open_post_count,
           COUNT(*) FILTER (WHERE pe.event_type = 'hide_post') as hide_post_count
    FROM post_events pe
    JOIN posts p ON p.id = pe.post_id
    WHERE pe.user_id = ${userId}
      AND pe.created_at >= ${lookbackStart}
      AND pe.created_at <= ${snapshotAt}
      AND p.community_id IS NULL
      AND p.moderation_status = 'visible'
      AND p.user_id IN ${db(uniqueAuthorIds)}
      AND pe.event_type IN ${db([...IMPLICIT_AUTHOR_EVENT_TYPES])}
    GROUP BY p.user_id
  `

  for (const row of rows) {
    signals.set(row.author_id, {
      impressions: toInt(row.impressions),
      view2s: toInt(row.view_2s_count),
      view5s: toInt(row.view_5s_count),
      openComments: toInt(row.open_comments_count),
      openProfile: toInt(row.open_profile_count),
      openPost: toInt(row.open_post_count),
      hidePost: toInt(row.hide_post_count),
    })
  }

  return signals
}
