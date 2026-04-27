"use client"

import type { RefObject } from "react"

import type { PostLabels } from "@/components/post-card"
import PostStream from "@/components/app/post-stream"
import type { Post } from "@/lib/types"

export default function HomeFeed({
  activeTab,
  onTabChange,
  homeHeaderHidden,
  homeHeaderHeight,
  homeHeaderRef,
  feedPosts,
  isFeedLoading,
  hasFeedError,
  isForYouLoadingMore,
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
  t,
}: {
  activeTab: "for-you" | "following"
  onTabChange: (tab: "for-you" | "following") => void
  homeHeaderHidden: boolean
  homeHeaderHeight: number
  homeHeaderRef: RefObject<HTMLDivElement | null>
  feedPosts: Post[]
  isFeedLoading: boolean
  hasFeedError: boolean
  isForYouLoadingMore: boolean
  currentUserId?: string | null
  pendingPollVotes: Record<string, boolean>
  postLabels: PostLabels
  onLike: (postId: string) => void
  onRepost: (postId: string) => void
  onBookmark: (postId: string) => void
  onQuoteRepost: (post: Post) => void
  onOpenComments: (post: Post) => void
  onOpenProfile: (userId: string, username?: string, sourcePostId?: string) => void
  onDelete: (postId: string) => void
  onShare: (post: Post) => void
  onFactCheck: (post: Post) => void
  onHide: (postId: string) => void
  onReport: (postId: string) => void
  onVotePoll: (postId: string, optionId: string) => void
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  return (
    <>
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 100,
          height: homeHeaderHidden ? 0 : homeHeaderHeight || "auto",
          overflow: "hidden",
          transition: "height 0.2s ease",
        }}
      >
        <div
          ref={homeHeaderRef}
          style={{
            background: "var(--ui-bg-glass)",
            backdropFilter: "blur(18px)",
            borderBottom: "1px solid var(--ui-border)",
            padding: "0 20px",
            transform: homeHeaderHidden ? "translateY(-100%)" : "translateY(0)",
            transition: "transform 0.2s ease",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "14px 0" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "7px" }}>
              <span style={{
                fontSize: "22px",
                fontWeight: 900,
                color: "var(--ui-primary)",
                letterSpacing: "-2px",
                lineHeight: 1,
                fontFamily: "var(--font-syne)",
              }}
              >
                /
              </span>
              <span style={{
                fontSize: "15px",
                fontWeight: 800,
                letterSpacing: "-0.5px",
                color: "var(--ui-text)",
                fontFamily: "var(--font-syne)",
              }}
              >
                Industry
              </span>
            </div>
          </div>
          <div style={{ display: "flex", borderBottom: "1px solid var(--ui-border)" }}>
            {(["for-you", "following"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => onTabChange(tab)}
                style={{
                  flex: 1,
                  padding: "14px",
                  textAlign: "center",
                  fontSize: "14px",
                  fontWeight: 700,
                  letterSpacing: "0.3px",
                  cursor: "pointer",
                  border: "none",
                  background: "transparent",
                  color: activeTab === tab ? "var(--ui-text)" : "var(--ui-muted)",
                  position: "relative",
                }}
              >
                {tab === "for-you" ? t("forYou") : t("followingTab")}
                {activeTab === tab && (
                  <div style={{
                    position: "absolute",
                    bottom: "-1px",
                    left: "50%",
                    transform: "translateX(-50%)",
                    width: "40px",
                    height: "2px",
                    borderRadius: "2px",
                    background: "var(--ui-primary)",
                  }}
                  />
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div>
        {isFeedLoading && feedPosts.length === 0 ? (
          <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
            {t("loading")}
          </div>
        ) : (
          <>
            <PostStream
              posts={feedPosts}
              emptyState={
                <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                  {hasFeedError ? t("feedLoadFailed") : t("noPostsFeed")}
                </div>
              }
              currentUserId={currentUserId}
              pendingPollVotes={pendingPollVotes}
              postLabels={postLabels}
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
            />
            {activeTab === "for-you" && isForYouLoadingMore && (
              <div style={{ padding: "18px 20px 30px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "14px" }}>
                {t("loading")}
              </div>
            )}
          </>
        )}
      </div>
    </>
  )
}
