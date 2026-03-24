import { withDbRetry, withIsolatedDbRetry } from '@/lib/server/db'
import { resolveProvider } from '@/lib/server/env'
import { getCacheAdapter } from '@/lib/server/cache'
import { loadForYouFeedPage as loadDatabaseForYouFeedPage } from '@/lib/feed/for-you'
import type { ForYouCursor, ForYouFeedPage } from '@/lib/feed/types'
import { attachPollsToPosts, loadPollsByPostId } from '@/lib/post-polls'
import { attachTagsToPosts, loadTagsByPostIds } from '@/lib/post-tags'

type FeedProvider = 'database'

type FeedService = {
  provider: FeedProvider
  loadForYouPage: (input: {
    userId: string | null
    cursor: ForYouCursor | null
    pageSize: number
  }) => Promise<ForYouFeedPage>
}

class DatabaseFeedService implements FeedService {
  provider: FeedProvider = 'database'

  async loadForYouPage({
    userId,
    cursor,
    pageSize,
  }: {
    userId: string | null
    cursor: ForYouCursor | null
    pageSize: number
  }) {
    // Stage 1 keeps cache optional, but the feed entry point already depends on the cache layer.
    getCacheAdapter()

    const page = await withDbRetry((db) =>
      loadDatabaseForYouFeedPage(db, {
        userId,
        cursor,
        pageSize,
      }),
    )

    const postIds = page.posts.map((post) => post.id)
    const pollsByPostId = await withIsolatedDbRetry((db) => loadPollsByPostId(db, postIds, userId))
    const tagsByPostId = await withIsolatedDbRetry((db) => loadTagsByPostIds(db, postIds))

    return {
      nextCursor: page.nextCursor,
      posts: attachTagsToPosts(attachPollsToPosts(page.posts, pollsByPostId), tagsByPostId),
    }
  }
}

let feedService: FeedService | null = null

export function getFeedService() {
  if (feedService) {
    return feedService
  }

  const provider = resolveProvider('FEED_PROVIDER', ['database'] as const, 'database')

  switch (provider) {
    case 'database':
      feedService = new DatabaseFeedService()
      return feedService
    default:
      throw new Error(`Unsupported FEED_PROVIDER: ${provider}`)
  }
}

export async function loadServerForYouFeedPage(input: {
  userId: string | null
  cursor: ForYouCursor | null
  pageSize: number
}) {
  return getFeedService().loadForYouPage(input)
}
