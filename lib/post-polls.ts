import postgres from 'postgres'
import { toInt } from './normalize'
import type { PostPoll } from './types'

type Db = ReturnType<typeof postgres>

type PollRow = {
  post_id: string
  poll_id: string
  option_id: string
  label: string
  position: number | string
  votes_count: number | string
  user_vote_option_id: string | null
}

export async function loadPollsByPostId(
  db: Db,
  postIds: string[],
  userId: string | null,
): Promise<Map<string, PostPoll>> {
  if (postIds.length === 0) return new Map()

  const rows = await db<PollRow[]>`
    WITH target_polls AS (
      SELECT id, post_id
      FROM post_polls
      WHERE post_id IN ${db(postIds)}
    ),
    vote_counts AS (
      SELECT option_id, COUNT(*) as votes_count
      FROM post_poll_votes
      WHERE poll_id IN (SELECT id FROM target_polls)
      GROUP BY option_id
    ),
    user_votes AS (
      SELECT poll_id, option_id
      FROM post_poll_votes
      WHERE poll_id IN (SELECT id FROM target_polls)
        ${userId ? db`AND user_id = ${userId}` : db`AND false`}
    )
    SELECT tp.post_id, tp.id as poll_id,
           po.id as option_id, po.label, po.position,
           COALESCE(vc.votes_count, 0) as votes_count,
           uv.option_id as user_vote_option_id
    FROM target_polls tp
    JOIN post_poll_options po ON po.poll_id = tp.id
    LEFT JOIN vote_counts vc ON vc.option_id = po.id
    LEFT JOIN user_votes uv ON uv.poll_id = tp.id
    ORDER BY tp.post_id, po.position ASC
  `

  const polls = new Map<string, PostPoll>()

  for (const row of rows) {
    const existing = polls.get(row.post_id)
    const votesCount = toInt(row.votes_count)

    if (!existing) {
      polls.set(row.post_id, {
        id: row.poll_id,
        total_votes: votesCount,
        user_vote_option_id: row.user_vote_option_id,
        options: [{
          id: row.option_id,
          label: row.label,
          position: toInt(row.position),
          votes_count: votesCount,
          percentage: 0,
        }],
      })
      continue
    }

    existing.total_votes += votesCount
    existing.options.push({
      id: row.option_id,
      label: row.label,
      position: toInt(row.position),
      votes_count: votesCount,
      percentage: 0,
    })

    if (!existing.user_vote_option_id && row.user_vote_option_id) {
      existing.user_vote_option_id = row.user_vote_option_id
    }
  }

  polls.forEach((poll) => {
    poll.options = poll.options
      .sort((a, b) => a.position - b.position)
      .map((option) => ({
        ...option,
        percentage: poll.total_votes > 0
          ? Math.round((option.votes_count / poll.total_votes) * 100)
          : 0,
      }))
  })

  return polls
}

export function attachPollsToPosts<T extends { id: string }>(
  posts: T[],
  pollsByPostId: Map<string, PostPoll>,
): Array<T & { poll: PostPoll | null }> {
  return posts.map((post) => ({
    ...post,
    poll: pollsByPostId.get(post.id) ?? null,
  }))
}
