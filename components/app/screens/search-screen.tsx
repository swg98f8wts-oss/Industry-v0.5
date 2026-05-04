"use client"

import type { ReactNode } from "react"
import dynamic from "next/dynamic"

import UserAvatar from "@/components/user-avatar"
import TagPill from "@/components/tag-pill"
import { NavSearchIcon as SearchIcon } from "@/components/icons"
import type { PostLabels } from "@/components/post-card"
import PostStream from "@/components/app/post-stream"
import type { SearchFilter } from "@/components/app/types"
import type { Post, SearchTag, User } from "@/lib/types"

const EventsTab = dynamic(() => import("@/components/events/events-tab"), {
  ssr: false,
  loading: () => (
    <div style={{ padding: "40px 16px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "14px" }}>
      Loading...
    </div>
  ),
})

type TrendingTagItem = {
  tag: string
  count: string
}

type TrendingAccountItem = User & {
  trend_meta?: string
}

export default function SearchScreen({
  isRussian,
  isSearching,
  searchQuery,
  debouncedSearchQuery,
  searchFilter,
  activeTag,
  searchAccounts,
  searchTags,
  searchPosts,
  tagPosts,
  trendingTags,
  trendingAccounts,
  trendingPosts,
  currentUser,
  currentUserId,
  pendingPollVotes,
  postLabels,
  onSearchQueryChange,
  onClearSearch,
  onSearchFilterChange,
  onClearActiveTag,
  onOpenTag,
  onSearchFollow,
  onOpenProfile,
  onLike,
  onRepost,
  onBookmark,
  onQuoteRepost,
  onOpenComments,
  onDelete,
  onShare,
  onFactCheck,
  onHide,
  onReport,
  onVotePoll,
  communitiesContent,
  eventInviteId,
  eventInviteToken,
  onEventInviteDismiss,
  t,
}: {
  isRussian: boolean
  isSearching: boolean
  searchQuery: string
  debouncedSearchQuery: string
  searchFilter: SearchFilter
  activeTag: string | null
  searchAccounts: User[]
  searchTags: SearchTag[]
  searchPosts: Post[]
  tagPosts: Post[]
  trendingTags: TrendingTagItem[]
  trendingAccounts: TrendingAccountItem[]
  trendingPosts: Post[]
  currentUser: User | null
  currentUserId?: string | null
  pendingPollVotes: Record<string, boolean>
  postLabels: PostLabels
  onSearchQueryChange: (value: string) => void
  onClearSearch: () => void
  onSearchFilterChange: (filter: SearchFilter) => void
  onClearActiveTag: () => void
  onOpenTag: (tag: string) => void
  onSearchFollow: (userId: string) => void
  onOpenProfile: (userId: string, username?: string, sourcePostId?: string) => void
  onLike: (postId: string) => void
  onRepost: (postId: string) => void
  onBookmark: (postId: string) => void
  onQuoteRepost: (post: Post) => void
  onOpenComments: (post: Post) => void
  onDelete: (postId: string) => void
  onShare: (post: Post) => void
  onFactCheck: (post: Post) => void
  onHide: (postId: string) => void
  onReport: (postId: string) => void
  onVotePoll: (postId: string, optionId: string) => void
  communitiesContent?: ReactNode
  eventInviteId?: string | null
  eventInviteToken?: string | null
  onEventInviteDismiss?: () => void
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  const hasPendingSearchQuery =
    searchQuery.trim().length > 0 &&
    searchQuery.trim() !== debouncedSearchQuery.trim()
  const hasEmptySearchQuery = searchQuery.trim().length === 0
  const showTrendingContent = hasEmptySearchQuery && !(searchFilter === "tags" && activeTag)
  const searchStatusLabel = isSearching || hasPendingSearchQuery
    ? t("searching")
    : t("noResultsFor", { query: searchQuery })
  const visibleAccounts: TrendingAccountItem[] = showTrendingContent ? trendingAccounts : searchAccounts
  const visibleTags = showTrendingContent ? trendingTags : searchTags
  const visiblePosts = showTrendingContent ? trendingPosts : searchPosts

  return (
    <>
      <div style={{
        position: "sticky",
        top: 0,
        zIndex: 100,
        background: "var(--ui-bg-glass)",
        backdropFilter: "blur(18px)",
        borderBottom: "1px solid var(--ui-border)",
        padding: "0 20px",
      }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px", padding: "14px 0" }}>
          <div
            data-ru-font="display"
            style={{ flex: 1, fontFamily: "var(--font-sans)", fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px", textAlign: "center" }}
          >
            {t("search")}
          </div>
        </div>
      </div>
      <div data-ru-font="display" style={{ padding: "16px 20px", fontFamily: "var(--font-sans)" }}>
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          background: "var(--ui-surface)",
          borderRadius: "100px",
          padding: "10px 16px",
          marginBottom: "20px",
          color: "var(--ui-muted)",
        }}
        >
          <SearchIcon />
          <input
            placeholder={t("searchPlaceholder")}
            value={searchQuery}
            onChange={(event) => onSearchQueryChange(event.target.value)}
            autoFocus
            style={{
              flex: 1,
              background: "transparent",
              border: "none",
              outline: "none",
              fontFamily: "var(--font-sans)",
              fontSize: "16px",
              color: "var(--ui-text)",
            }}
          />
          {searchQuery && (
            <button
              onClick={onClearSearch}
              style={{
                background: "transparent",
                border: "none",
                cursor: "pointer",
                color: "var(--ui-muted)",
                fontSize: "20px",
                lineHeight: 1,
              }}
            >
              {"x"}
            </button>
          )}
        </div>
        <div
          style={{
            display: "flex",
            gap: "8px",
            marginBottom: "20px",
            flexWrap: "nowrap",
            overflowX: "auto",
            overflowY: "hidden",
            scrollbarWidth: "none",
            WebkitOverflowScrolling: "touch",
            msOverflowStyle: "none",
            paddingBottom: "2px",
          }}
        >
          {([
            ["posts", t("searchPosts")],
            ["tags", t("searchTags")],
            ["accounts", t("searchAccounts")],
            ["communities", t("searchCommunities")],
            ["events", "Events"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => onSearchFilterChange(key)}
              style={{
                flex: "0 0 auto",
                padding: isRussian ? "10px 11px" : "10px 12px",
                borderRadius: "999px",
                border: "1px solid var(--ui-border-strongest)",
                background: searchFilter === key ? "var(--ui-surface-2)" : "transparent",
                color: searchFilter === key ? "var(--ui-text)" : "var(--ui-muted)",
                fontFamily: "var(--font-sans)",
                fontSize: "13px",
                fontWeight: 700,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {searchFilter === "events" ? (
          <EventsTab
            isRussian={isRussian}
            inviteEventId={eventInviteId}
            inviteToken={eventInviteToken}
            onInviteDismiss={onEventInviteDismiss}
          />
        ) : searchFilter === "communities" ? (
          communitiesContent
        ) : searchFilter === "accounts" ? (
          visibleAccounts.length === 0 ? (
            <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
              {showTrendingContent ? t("nothingTrendingYet") : searchStatusLabel}
            </div>
          ) : (
            <div>
              {showTrendingContent && (
                <div style={{ fontSize: "18px", fontWeight: 800, letterSpacing: "-0.5px", marginBottom: "12px" }}>
                  {t("trending")}
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {visibleAccounts.map((user) => (
                  <div
                    key={user.id}
                    onClick={() => onOpenProfile(user.id, user.username)}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                      padding: "14px 0",
                      border: "none",
                      borderBottom: "1px solid var(--ui-border)",
                      background: "transparent",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
                      <UserAvatar
                        src={user.avatar_url}
                        initials={user.avatar_initials}
                        color={user.avatar_color}
                        size={42}
                        alt={user.display_name}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: "15px", fontWeight: 700 }}>{user.display_name}</div>
                        <div style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
                          @{user.username}
                        </div>
                        {showTrendingContent && user.trend_meta && (
                          <div style={{ fontSize: "11px", color: "var(--ui-muted-2)", marginTop: "4px" }}>
                            {user.trend_meta}
                          </div>
                        )}
                      </div>
                    </div>
                    {currentUser?.id !== user.id && (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation()
                          onSearchFollow(user.id)
                        }}
                        style={{
                          padding: "8px 14px",
                          borderRadius: "999px",
                          border: user.follow_status === "accepted" || user.follow_status === "pending" ? "1px solid var(--ui-border-strongest)" : "none",
                          background: user.follow_status === "accepted" || user.follow_status === "pending" ? "transparent" : "var(--ui-primary)",
                          color: "var(--ui-text)",
                          fontFamily: "var(--font-sans)",
                          fontSize: "12px",
                          fontWeight: 700,
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {user.follow_status === "pending" ? t("requested") : user.is_following ? t("following") : t("follow")}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )
        ) : searchFilter === "tags" ? (
          activeTag ? (
            <div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "14px", flexWrap: "wrap" }}>
                <TagPill tag={activeTag} />
                <button
                  type="button"
                  onClick={onClearActiveTag}
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "var(--ui-primary)",
                    fontFamily: "var(--font-sans)",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: "pointer",
                    padding: 0,
                    whiteSpace: "nowrap",
                  }}
                >
                  {t("allTags")}
                </button>
              </div>
              <PostStream
                posts={tagPosts}
                emptyState={
                  <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                    {isSearching ? t("searching") : t("noResultsFor", { query: activeTag })}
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
            </div>
          ) : visibleTags.length === 0 ? (
            <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
              {showTrendingContent ? t("nothingTrendingYet") : searchStatusLabel}
            </div>
          ) : (
            <div>
              {showTrendingContent && (
                <div style={{ fontSize: "18px", fontWeight: 800, letterSpacing: "-0.5px", marginBottom: "12px" }}>
                  {t("trending")}
                </div>
              )}
              {visibleTags.map((tag) => (
                <button
                  key={tag.tag}
                  type="button"
                  onClick={() => onOpenTag(tag.tag)}
                  style={{
                    width: "100%",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "12px 0",
                    border: "none",
                    borderBottom: "1px solid var(--ui-border)",
                    background: "transparent",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <span style={{ fontSize: "15px", fontWeight: 700 }}>{tag.tag}</span>
                  <span style={{ fontSize: "12px", fontFamily: "var(--font-mono)", color: "var(--ui-muted)" }}>
                    {tag.count}
                  </span>
                </button>
              ))}
            </div>
          )
        ) : (
          <div>
            {showTrendingContent && (
              <div style={{ fontSize: "18px", fontWeight: 800, letterSpacing: "-0.5px", marginBottom: "12px" }}>
                {t("trending")}
              </div>
            )}
            <PostStream
              posts={visiblePosts}
              emptyState={
                <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                  {showTrendingContent ? t("nothingTrendingYet") : searchStatusLabel}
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
          </div>
        )}
      </div>
    </>
  )
}
