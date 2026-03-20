import type { Post } from '@/lib/types'

export type CandidateBucket = 'followed' | 'high_quality' | 'personalized' | 'exploration'

export interface ViewerAuthorSignals {
  likes: number
  comments: number
  reposts: number
  bookmarks: number
}

export interface ViewerImplicitAuthorSignals {
  impressions: number
  view2s: number
  view5s: number
  openComments: number
  openProfile: number
  openPost: number
  hidePost: number
}

export interface FeedCandidateMetrics {
  id: string
  userId: string
  createdAt: string
  isRepost: boolean
  originalPostId: string | null
  likesCount: number
  commentsCount: number
  repostsCount: number
  bookmarksCount: number
}

export interface FeedCandidate extends FeedCandidateMetrics {
  bucketSources: CandidateBucket[]
  isFollowedAuthor: boolean
  viewerAuthorSignals: ViewerAuthorSignals
  viewerImplicitAuthorSignals: ViewerImplicitAuthorSignals
}

export interface FeedScoreBreakdown {
  followedBoost: number
  affinityBoost: number
  implicitAffinityBoost: number
  engagementScore: number
  freshnessScore: number
  weakSignalPenalty: number
}

export interface RankedFeedCandidate extends FeedCandidate {
  score: number
  scoreBreakdown: FeedScoreBreakdown
}

export interface ForYouCursor {
  snapshotAt: string
  score: number
  createdAt: string
  id: string
}

export interface FeedPostHydrationMetrics {
  id: string
  likesCount: number
  commentsCount: number
  repostsCount: number
  bookmarksCount: number
}

export interface ForYouFeedMetricsPage {
  metrics: FeedPostHydrationMetrics[]
  nextCursor: string | null
}

export interface ForYouFeedPage {
  posts: Post[]
  nextCursor: string | null
}
