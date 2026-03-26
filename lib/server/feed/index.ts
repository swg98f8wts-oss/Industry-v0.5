import { resolveProvider } from '@/lib/server/env'
import { getCacheAdapter } from '@/lib/server/cache'
import { getCacheTtls } from '@/lib/server/cache/config'
import { cacheKeys } from '@/lib/server/cache/keys'
import { loadThroughCache } from '@/lib/server/cache/service'
import { loadForYouFeedPage as loadPipelineForYouFeedPage } from '@/lib/server/feed/for-you-pipeline'
import { incrementCounter } from '@/lib/server/observability/store'
import type { ForYouCursor, ForYouFeedPage } from '@/lib/feed/types'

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
    getCacheAdapter()
    incrementCounter('feed.for_you.request')

    const ttlSeconds = getCacheTtls().forYouFeedSeconds
    const cacheKey = cacheKeys.feedForYou({
      userId,
      cursor: cursor ? Buffer.from(JSON.stringify(cursor)).toString('base64url') : null,
      pageSize,
    })

    return loadThroughCache(cacheKey, ttlSeconds, () =>
      loadPipelineForYouFeedPage({
        userId,
        cursor,
        pageSize,
      }),
      {
        metric: 'feed.for_you.page',
      },
    )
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
