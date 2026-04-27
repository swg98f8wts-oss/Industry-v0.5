"use client"

import type { ReactNode } from "react"

import PostCard, { type PostLabels } from "@/components/post-card"
import type { Post } from "@/lib/types"

type PostStreamProps = {
  posts: Post[]
  emptyState?: ReactNode
  currentUserId?: string | null
  pendingPollVotes: Record<string, boolean>
  postLabels: PostLabels
  onLike: (postId: string) => void
  onRepost: (postId: string) => void
  onBookmark: (postId: string) => void
  onQuoteRepost: (post: Post) => void
  onOpenComments: (post: Post) => void
  onOpenProfile: (userId: string, username?: string, sourcePostId?: string) => void
  onDelete?: (postId: string) => void
  onShare: (post: Post) => void
  onFactCheck?: (post: Post) => void
  onHide?: (postId: string) => void
  onReport?: (postId: string) => void
  onVotePoll?: (postId: string, optionId: string) => void
}

export default function PostStream({
  posts,
  emptyState = null,
  currentUserId,
  pendingPollVotes,
  postLabels,
  onLike,
  onRepost,
  onBookmark,
  onQuoteRepost,
  onOpenComments,
  onOpenProfile,
  onDelete,
  onShare,
  onFactCheck,
  onHide,
  onReport,
  onVotePoll,
}: PostStreamProps) {
  if (posts.length === 0) {
    return <>{emptyState}</>
  }

  return (
    <>
      {posts.map((post) => (
        <PostCard
          key={post.id}
          post={post}
          onLike={onLike}
          onRepost={onRepost}
          onBookmark={onBookmark}
          onQuoteRepost={onQuoteRepost}
          onOpenComments={onOpenComments}
          onOpenProfile={onOpenProfile}
          onDelete={onDelete}
          onShare={onShare}
          onFactCheck={onFactCheck}
          onHide={onHide}
          onReport={onReport}
          onVotePoll={onVotePoll}
          isPollVotePending={Boolean(pendingPollVotes[post.id])}
          currentUserId={currentUserId}
          truncateContent
          labels={postLabels}
        />
      ))}
    </>
  )
}
