"use client"

import PostStream from "@/components/app/post-stream"
import type { PostLabels } from "@/components/post-card"
import type { CommunityMembershipRequest, CommunitySummary, Post } from "@/lib/types"

function visibilityLabel(
  visibility: CommunitySummary["visibility"],
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  if (visibility === "restricted") {
    return t("communityRestricted")
  }

  if (visibility === "private") {
    return t("communityPrivate")
  }

  return t("communityPublic")
}

function membershipLabel(
  community: CommunitySummary,
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  if (community.membership_role === "owner") {
    return t("communityOwner")
  }

  if (community.membership_status === "accepted") {
    return t("leaveCommunity")
  }

  if (community.membership_status === "pending") {
    return t("cancelRequest")
  }

  return community.visibility === "public"
    ? t("joinCommunity")
    : t("requestJoin")
}

export default function CommunityDetailScreen({
  community,
  posts,
  requests,
  showRequests,
  isPostsLoading,
  isRequestsLoading,
  pendingMembershipAction,
  resolvingRequests,
  currentUserId,
  pendingPollVotes,
  postLabels,
  onBack,
  onJoinCommunity,
  onLeaveCommunity,
  onWriteCommunity,
  onToggleRequests,
  onResolveRequest,
  onLike,
  onRepost,
  onBookmark,
  onQuoteRepost,
  onOpenComments,
  onOpenProfile,
  onDelete,
  onShare,
  onHide,
  onReport,
  onVotePoll,
  t,
}: {
  community: CommunitySummary
  posts: Post[]
  requests: CommunityMembershipRequest[]
  showRequests: boolean
  isPostsLoading: boolean
  isRequestsLoading: boolean
  pendingMembershipAction: boolean
  resolvingRequests: Record<string, boolean>
  currentUserId?: string | null
  pendingPollVotes: Record<string, boolean>
  postLabels: PostLabels
  onBack: () => void
  onJoinCommunity: (communityId: string) => void
  onLeaveCommunity: (communityId: string) => void
  onWriteCommunity: () => void
  onToggleRequests: () => void
  onResolveRequest: (userId: string, action: "approve" | "decline") => void
  onLike: (postId: string) => void
  onRepost: (postId: string) => void
  onBookmark: (postId: string) => void
  onQuoteRepost: (post: Post) => void
  onOpenComments: (post: Post) => void
  onOpenProfile: (userId: string, username?: string, sourcePostId?: string) => void
  onDelete?: (postId: string) => void
  onShare: (post: Post) => void
  onHide?: (postId: string) => void
  onReport?: (postId: string) => void
  onVotePoll?: (postId: string, optionId: string) => void
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  const canLeave = community.membership_role !== "owner" && community.membership_status !== "none"
  const canWrite = community.can_write

  return (
    <>
      <div
        style={{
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
          <button
            type="button"
            onClick={onBack}
            style={{
              border: "none",
              background: "transparent",
              color: "var(--ui-text)",
              fontSize: "18px",
              fontWeight: 800,
              cursor: "pointer",
              padding: 0,
            }}
          >
            {"<"}
          </button>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div data-ru-font="display" style={{ fontFamily: "var(--font-sans)", fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px" }}>
              {community.name}
            </div>
            <div style={{ marginTop: "2px", fontSize: "11px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
              {visibilityLabel(community.visibility, t)}
            </div>
          </div>
          {community.can_manage_requests && (
            <button
              type="button"
              onClick={onToggleRequests}
              style={{
                padding: "10px 12px",
                borderRadius: "999px",
                border: "1px solid var(--ui-border-strongest)",
                background: showRequests ? "var(--ui-surface-2)" : "transparent",
                color: "var(--ui-text)",
                fontFamily: "var(--font-sans)",
                fontSize: "12px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {t("communityRequests")}
            </button>
          )}
        </div>
      </div>

      <div style={{ padding: "18px 20px 0" }}>
        <div
          style={{
            padding: "18px",
            borderRadius: "24px",
            background: "var(--ui-panel)",
            border: "1px solid var(--ui-border)",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "8px" }}>
              <span style={{ fontSize: "22px", fontWeight: 900, letterSpacing: "-0.05em" }}>
                {community.name}
              </span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  minHeight: "24px",
                  padding: "0 10px",
                  borderRadius: "999px",
                  background: "var(--ui-surface)",
                  color: "var(--ui-muted)",
                  fontSize: "11px",
                  fontWeight: 700,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                }}
              >
                {visibilityLabel(community.visibility, t)}
              </span>
            </div>
            <div style={{ fontSize: "14px", lineHeight: 1.7, color: "var(--ui-muted-2)" }}>
              {community.description || t("communityNoDescription")}
            </div>
          </div>

          <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", color: "var(--ui-muted)", fontSize: "12px", fontFamily: "var(--font-mono)" }}>
            <span>{t("communityMembersCount", { count: community.members_count })}</span>
            <span>{t("communityPostsCount", { count: community.posts_count })}</span>
            <span>{t("communityOwnerBy", { name: community.owner_display_name || community.owner_username || "Industry" })}</span>
          </div>

          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            {canWrite && (
              <button
                type="button"
                onClick={onWriteCommunity}
                style={{
                  padding: "11px 16px",
                  borderRadius: "999px",
                  border: "none",
                  background: "var(--ui-primary)",
                  color: "#fff",
                  fontFamily: "var(--font-sans)",
                  fontSize: "13px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {t("writeToCommunity")}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (canLeave) {
                  onLeaveCommunity(community.id)
                  return
                }

                if (community.membership_status === "none") {
                  onJoinCommunity(community.id)
                }
              }}
              disabled={pendingMembershipAction || community.membership_role === "owner"}
              style={{
                padding: "11px 16px",
                borderRadius: "999px",
                border: "1px solid var(--ui-border-strongest)",
                background: community.membership_status === "none" ? "transparent" : "var(--ui-surface)",
                color: "var(--ui-text)",
                fontFamily: "var(--font-sans)",
                fontSize: "13px",
                fontWeight: 700,
                cursor:
                  pendingMembershipAction || community.membership_role === "owner"
                    ? "default"
                    : "pointer",
                opacity: pendingMembershipAction ? 0.65 : 1,
              }}
            >
              {pendingMembershipAction ? t("loading") : membershipLabel(community, t)}
            </button>
          </div>
        </div>

        {showRequests && community.can_manage_requests && (
          <div
            style={{
              marginTop: "16px",
              padding: "16px",
              borderRadius: "22px",
              border: "1px solid var(--ui-border)",
              background: "var(--ui-panel)",
            }}
          >
            <div style={{ marginBottom: "12px", fontSize: "15px", fontWeight: 800, letterSpacing: "-0.03em" }}>
              {t("communityRequests")}
            </div>
            {isRequestsLoading ? (
              <div style={{ color: "var(--ui-muted-2)", fontSize: "14px" }}>{t("loading")}</div>
            ) : requests.length === 0 ? (
              <div style={{ color: "var(--ui-muted-2)", fontSize: "14px" }}>{t("communityNoRequests")}</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                {requests.map((request) => (
                  <div
                    key={request.user.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                      padding: "12px 0",
                      borderBottom: "1px solid var(--ui-border)",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: "14px", fontWeight: 700 }}>{request.user.display_name}</div>
                      <div style={{ marginTop: "4px", fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
                        @{request.user.username}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        onClick={() => onResolveRequest(request.user.id, "decline")}
                        disabled={Boolean(resolvingRequests[request.user.id])}
                        style={{
                          padding: "9px 12px",
                          borderRadius: "999px",
                          border: "1px solid var(--ui-border-strongest)",
                          background: "transparent",
                          color: "var(--ui-text)",
                          fontFamily: "var(--font-sans)",
                          fontSize: "12px",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {t("decline")}
                      </button>
                      <button
                        type="button"
                        onClick={() => onResolveRequest(request.user.id, "approve")}
                        disabled={Boolean(resolvingRequests[request.user.id])}
                        style={{
                          padding: "9px 12px",
                          borderRadius: "999px",
                          border: "none",
                          background: "var(--ui-primary)",
                          color: "#fff",
                          fontFamily: "var(--font-sans)",
                          fontSize: "12px",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {t("approve")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!community.can_read ? (
          <div
            style={{
              marginTop: "16px",
              padding: "32px 18px",
              borderRadius: "22px",
              border: "1px solid var(--ui-border)",
              background: "var(--ui-panel)",
              color: "var(--ui-muted-2)",
              fontSize: "14px",
              lineHeight: 1.7,
            }}
          >
            {t("communityPrivateContent")}
          </div>
        ) : (
          <div style={{ marginTop: "16px" }}>
            <PostStream
              posts={posts}
              emptyState={
                <div
                  style={{
                    padding: "32px 18px",
                    borderRadius: "22px",
                    border: "1px solid var(--ui-border)",
                    background: "var(--ui-panel)",
                    color: "var(--ui-muted-2)",
                    fontSize: "14px",
                  }}
                >
                  {isPostsLoading ? t("loading") : t("communityNoPosts")}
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
