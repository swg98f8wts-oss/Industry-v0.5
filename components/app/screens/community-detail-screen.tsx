"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { ChangeEvent } from "react"

import PostStream from "@/components/app/post-stream"
import { AdaptiveCommunityLabel } from "@/components/app/screens/community-ui-primitives"
import ImageCropModal from "@/components/image-crop-modal"
import { BackIcon } from "@/components/icons"
import type { PostLabels } from "@/components/post-card"
import UserAvatar from "@/components/user-avatar"
import { ProfileBanner } from "@/components/app/screens/profile-screen"
import type { CommunityMember, CommunityMembershipRequest, CommunitySummary, Post } from "@/lib/types"

const COMMUNITY_BANNER_HEIGHT = 176
const COMMUNITY_STICKY_ACTIONS_TOP = "68px"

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

function visibilityDescription(
  visibility: CommunitySummary["visibility"],
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  if (visibility === "restricted") {
    return t("communityVisibilityRestrictedHint")
  }

  if (visibility === "private") {
    return t("communityVisibilityPrivateHint")
  }

  return t("communityVisibilityPublicHint")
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

function roleLabel(
  role: CommunityMember["role"] | CommunitySummary["membership_role"],
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  if (role === "owner") {
    return t("communityOwner")
  }

  if (role === "moderator") {
    return t("communityModerator")
  }

  return t("communityMember")
}

function membershipHint(
  community: CommunitySummary,
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  if (community.membership_status === "pending") {
    return t("communityPendingReview")
  }

  if (community.membership_status === "none" && community.visibility === "restricted") {
    return t("communityRestrictedJoinHint")
  }

  if (community.membership_status === "none" && community.visibility === "private") {
    return t("communityPrivateJoinHint")
  }

  return null
}

type DetailControlButtonProps = {
  label: string
  onClick: () => void
  tone?: "primary" | "secondary"
  disabled?: boolean
  flex?: string
  minWidth?: string
}

function DetailControlButton({
  label,
  onClick,
  tone = "secondary",
  disabled = false,
  flex,
  minWidth,
}: DetailControlButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        flex,
        minWidth,
        minHeight: "42px",
        padding: "8px 12px",
        borderRadius: "999px",
        border: tone === "primary" ? "none" : "1px solid var(--ui-border-strongest)",
        background: tone === "primary" ? "var(--ui-primary)" : "transparent",
        color: tone === "primary" ? "#fff" : "var(--ui-text)",
        fontFamily: "var(--font-sans)",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.65 : 1,
        boxShadow: tone === "primary" ? "0 18px 32px -24px var(--ui-primary-shadow)" : "none",
      }}
    >
      <AdaptiveCommunityLabel
        label={label}
        maxFontSize={12}
        minFontSize={9.5}
        targetLength={11}
        style={{
          fontWeight: tone === "primary" ? 800 : 700,
          color: "inherit",
        }}
      />
    </button>
  )
}

export default function CommunityDetailScreen({
  community,
  posts,
  requests,
  members,
  showRequests,
  isPostsLoading,
  isRequestsLoading,
  isMembersLoading,
  postsErrorMessage,
  requestsErrorMessage,
  membersErrorMessage,
  pendingMembershipAction,
  resolvingRequests,
  pendingRoleChanges,
  currentUserId,
  pendingPollVotes,
  postLabels,
  onBack,
  onJoinCommunity,
  onLeaveCommunity,
  onUpdateBanner,
  onUpdateCommunity,
  onDeleteCommunity,
  onWriteCommunity,
  onToggleRequests,
  onResolveRequest,
  onChangeMemberRole,
  onRetryPosts,
  onRetryRequests,
  onRetryMembers,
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
  community: CommunitySummary
  posts: Post[]
  requests: CommunityMembershipRequest[]
  members: CommunityMember[]
  showRequests: boolean
  isPostsLoading: boolean
  isRequestsLoading: boolean
  isMembersLoading: boolean
  postsErrorMessage?: string | null
  requestsErrorMessage?: string | null
  membersErrorMessage?: string | null
  pendingMembershipAction: boolean
  resolvingRequests: Record<string, boolean>
  pendingRoleChanges: Record<string, boolean>
  currentUserId?: string | null
  pendingPollVotes: Record<string, boolean>
  postLabels: PostLabels
  onBack: () => void
  onJoinCommunity: (communityId: string) => void
  onLeaveCommunity: (communityId: string) => void
  onUpdateBanner: (bannerUrl: string | null) => Promise<void> | void
  onUpdateCommunity: (input: {
    name: string
    description: string
    visibility: CommunitySummary["visibility"]
  }) => Promise<void> | void
  onDeleteCommunity: () => Promise<void> | void
  onWriteCommunity: () => void
  onToggleRequests: () => void
  onResolveRequest: (userId: string, action: "approve" | "decline") => void
  onChangeMemberRole: (userId: string, role: "member" | "moderator") => void
  onRetryPosts?: () => void
  onRetryRequests?: () => void
  onRetryMembers?: () => void
  onLike: (postId: string) => void
  onRepost: (postId: string) => void
  onBookmark: (postId: string) => void
  onQuoteRepost: (post: Post) => void
  onOpenComments: (post: Post) => void
  onOpenProfile: (userId: string, username?: string, sourcePostId?: string) => void
  onDelete?: (postId: string) => void
  onShare: (post: Post) => void
  onFactCheck: (post: Post) => void
  onHide?: (postId: string) => void
  onReport?: (postId: string) => void
  onVotePoll?: (postId: string, optionId: string) => void
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  const bannerInputRef = useRef<HTMLInputElement>(null)
  const [bannerUploading, setBannerUploading] = useState(false)
  const [showEditCommunity, setShowEditCommunity] = useState(false)
  const [savingCommunityDetails, setSavingCommunityDetails] = useState(false)
  const [deletingCommunity, setDeletingCommunity] = useState(false)
  const [editName, setEditName] = useState(community.name)
  const [editDescription, setEditDescription] = useState(community.description)
  const [editVisibility, setEditVisibility] = useState<CommunitySummary["visibility"]>(community.visibility)
  const [pendingBannerCrop, setPendingBannerCrop] = useState<{
    objectUrl: string
  } | null>(null)
  const canLeave = community.membership_role !== "owner" && community.membership_status !== "none"
  const canManageBanner = community.membership_role === "owner"
  const canEditCommunity = community.membership_role === "owner"
  const canModeratePosts = community.can_manage_requests
  const canWrite = community.can_write
  const showMembershipAction = community.membership_role !== "owner"
  const showPrimaryActions = canWrite || showMembershipAction
  const statusHint = membershipHint(community, t)
  const viewerRoleLabel = community.membership_role !== "none" ? roleLabel(community.membership_role, t) : null
  const moderationPosts = posts.filter((post) => post.user_id !== currentUserId)
  const sortedMembers = [...members].sort((left, right) => {
    const rank = { owner: 0, moderator: 1, member: 2 } as const
    const roleGap = rank[left.role] - rank[right.role]
    if (roleGap !== 0) {
      return roleGap
    }

    return left.joined_at.localeCompare(right.joined_at)
  })
  const membershipActionText = pendingMembershipAction ? t("loading") : membershipLabel(community, t)
  const ownerBannerActionText = bannerUploading
    ? t("loading")
    : community.banner_url
      ? t("adjustBanner")
      : t("uploadBanner")

  useEffect(() => {
    return () => {
      if (pendingBannerCrop?.objectUrl) {
        URL.revokeObjectURL(pendingBannerCrop.objectUrl)
      }
    }
  }, [pendingBannerCrop])

  useEffect(() => {
    if (!showEditCommunity) {
      return
    }

    setEditName(community.name)
    setEditDescription(community.description)
    setEditVisibility(community.visibility)
  }, [community.description, community.name, community.visibility, showEditCommunity])

  useEffect(() => {
    if (!showEditCommunity || typeof document === "undefined") {
      return
    }

    const previousBodyOverflow = document.body.style.overflow
    const previousHtmlOverflow = document.documentElement.style.overflow

    document.body.style.overflow = "hidden"
    document.documentElement.style.overflow = "hidden"

    return () => {
      document.body.style.overflow = previousBodyOverflow
      document.documentElement.style.overflow = previousHtmlOverflow
    }
  }, [showEditCommunity])

  useEffect(() => {
    if (!showRequests || typeof document === "undefined") {
      return
    }

    const previousBodyOverflow = document.body.style.overflow
    const previousHtmlOverflow = document.documentElement.style.overflow

    document.body.style.overflow = "hidden"
    document.documentElement.style.overflow = "hidden"

    return () => {
      document.body.style.overflow = previousBodyOverflow
      document.documentElement.style.overflow = previousHtmlOverflow
    }
  }, [showRequests])

  const uploadBannerImage = useCallback(async (file: File) => {
    const formData = new FormData()
    formData.append("file", file)
    formData.append("scope", "banners")

    const res = await fetch("/api/upload", {
      method: "POST",
      body: formData,
    })
    const data = await res.json().catch(() => null)
    if (!res.ok || !data?.url) {
      throw new Error(data?.error || t("somethingWrong"))
    }

    return data.url as string
  }, [t])

  const handleBannerFileSelect = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) {
      return
    }

    setPendingBannerCrop({
      objectUrl: URL.createObjectURL(file),
    })
  }, [])

  const handleBannerCropClose = useCallback(() => {
    setPendingBannerCrop(null)
  }, [])

  const handleBannerCropApply = useCallback(async (file: File) => {
    if (!pendingBannerCrop) {
      return
    }

    setBannerUploading(true)

    try {
      const bannerUrl = await uploadBannerImage(file)
      await onUpdateBanner(bannerUrl)
      setPendingBannerCrop(null)
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setBannerUploading(false)
    }
  }, [onUpdateBanner, pendingBannerCrop, t, uploadBannerImage])

  const handleEditCommunityClose = useCallback(() => {
    setShowEditCommunity(false)
    setEditName(community.name)
    setEditDescription(community.description)
    setEditVisibility(community.visibility)
  }, [community.description, community.name, community.visibility])

  const handleEditCommunitySave = useCallback(async () => {
    if (!canEditCommunity || savingCommunityDetails || editName.trim().length < 3) {
      return
    }

    setSavingCommunityDetails(true)

    try {
      await onUpdateCommunity({
        name: editName.trim(),
        description: editDescription,
        visibility: editVisibility,
      })
      setShowEditCommunity(false)
    } catch {
      // The parent handler already reports a user-facing error.
    } finally {
      setSavingCommunityDetails(false)
    }
  }, [
    canEditCommunity,
    editDescription,
    editName,
    editVisibility,
    onUpdateCommunity,
    savingCommunityDetails,
  ])

  const handleDeleteCommunity = useCallback(async () => {
    if (!canEditCommunity || deletingCommunity) {
      return
    }

    setDeletingCommunity(true)

    try {
      await onDeleteCommunity()
    } finally {
      setDeletingCommunity(false)
    }
  }, [canEditCommunity, deletingCommunity, onDeleteCommunity])

  return (
    <>
      <div
        style={{
          width: "100%",
          maxWidth: "100%",
        }}
      >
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
              width: 32,
              height: 32,
              borderRadius: "50%",
              border: "none",
              background: "var(--ui-surface)",
              color: "var(--ui-text)",
              cursor: "pointer",
              padding: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <BackIcon size={18} />
          </button>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "16px",
                fontWeight: 760,
                letterSpacing: "-0.02em",
                lineHeight: 1.15,
              }}
            >
              {community.name}
            </div>
          </div>
          {community.can_manage_requests && (
            <button
              type="button"
              onClick={onToggleRequests}
              style={{
                minWidth: "112px",
                minHeight: "40px",
                padding: "8px 12px",
                borderRadius: "999px",
                border: "1px solid var(--ui-border-strongest)",
                background: showRequests ? "var(--ui-surface-2)" : "transparent",
                color: "var(--ui-text)",
                fontFamily: "var(--font-sans)",
                cursor: "pointer",
              }}
            >
              <AdaptiveCommunityLabel
                label={t("communityModeration")}
                maxFontSize={12}
                minFontSize={10.5}
                targetLength={13}
                style={{ fontWeight: 700, color: "inherit" }}
              />
            </button>
          )}
        </div>
      </div>

      <div style={{ padding: "16px 20px 0", display: "grid", gap: "16px" }}>
        <div
          style={{
            display: "grid",
            gap: "14px",
            padding: "0 2px",
          }}
        >
          <input
            ref={bannerInputRef}
            type="file"
            accept="image/jpeg,image/png,image/gif,image/webp"
            onChange={handleBannerFileSelect}
            style={{ display: "none" }}
          />

          <div
            style={{
              position: "relative",
              margin: "-16px -22px 0",
              overflow: "hidden",
            }}
          >
            <ProfileBanner
              url={community.banner_url}
              seed={community.id}
              height={COMMUNITY_BANNER_HEIGHT}
            />
            <div
              aria-hidden
              style={{
                position: "absolute",
                inset: 0,
                background: "linear-gradient(180deg, rgba(0, 0, 0, 0.08) 0%, transparent 22%, var(--ui-bg) 100%)",
                pointerEvents: "none",
              }}
            />
            {canManageBanner && (
              <button
                type="button"
                onClick={() => bannerInputRef.current?.click()}
                disabled={bannerUploading}
                style={{
                  position: "absolute",
                  top: "14px",
                  right: "14px",
                  minHeight: "36px",
                  padding: "8px 12px",
                  borderRadius: "999px",
                  border: "1px solid var(--ui-border-strongest)",
                  background: "var(--ui-bg-glass)",
                  color: "var(--ui-text)",
                  fontFamily: "var(--font-sans)",
                  cursor: bannerUploading ? "default" : "pointer",
                  opacity: bannerUploading ? 0.72 : 1,
                  backdropFilter: "blur(12px)",
                }}
              >
                <AdaptiveCommunityLabel
                  label={ownerBannerActionText}
                  maxFontSize={11.5}
                  minFontSize={9.5}
                  targetLength={14}
                  style={{ fontWeight: 700, color: "inherit" }}
                />
              </button>
            )}
          </div>

          <div style={{ display: "flex", gap: "12px", alignItems: "flex-start", marginTop: "-34px", position: "relative" }}>
            <div style={{ minWidth: 0, flex: 1, display: "grid", gap: "10px" }}>
              <div
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: "20px",
                  fontWeight: 780,
                  lineHeight: 1.08,
                  letterSpacing: "-0.03em",
                  color: "var(--ui-text)",
                }}
              >
                {community.name}
              </div>
              <div
                style={{
                  display: "flex",
                  gap: "6px",
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    minHeight: "24px",
                    padding: "0 9px",
                    borderRadius: "999px",
                    background: "var(--ui-surface)",
                    color: "var(--ui-muted)",
                    fontFamily: "var(--font-sans)",
                    textTransform: "uppercase",
                  }}
                >
                  <AdaptiveCommunityLabel
                    label={visibilityLabel(community.visibility, t)}
                    maxFontSize={10}
                    minFontSize={8.75}
                    targetLength={10}
                    style={{ fontWeight: 750, color: "inherit", letterSpacing: "0.08em" }}
                  />
                </span>
                <div
                  style={{
                    display: "flex",
                    gap: "6px",
                    alignItems: "center",
                    flexWrap: "wrap",
                  }}
                >
                  {viewerRoleLabel && (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        minHeight: "24px",
                        padding: "0 9px",
                        borderRadius: "999px",
                        background: "var(--ui-surface-2)",
                        color: "var(--ui-text)",
                        fontFamily: "var(--font-sans)",
                      }}
                    >
                      <AdaptiveCommunityLabel
                        label={viewerRoleLabel}
                        maxFontSize={10}
                        minFontSize={8.75}
                        targetLength={10}
                        style={{ fontWeight: 700, color: "inherit" }}
                      />
                    </span>
                  )}
                </div>
              </div>
              <div
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: "14px",
                  fontWeight: 500,
                  lineHeight: 1.58,
                  letterSpacing: "-0.01em",
                  color: "var(--ui-muted-25)",
                }}
              >
                {community.description || t("communityNoDescription")}
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              gap: "14px",
              flexWrap: "wrap",
              color: "var(--ui-muted-25)",
              fontSize: "13px",
              fontWeight: 500,
              fontFamily: "var(--font-sans)",
              lineHeight: 1.45,
              letterSpacing: "-0.01em",
            }}
          >
            <span>{t("communityMembersCount", { count: community.members_count })}</span>
            <span>{t("communityPostsCount", { count: community.posts_count })}</span>
          </div>

        </div>

        {(community.can_read || statusHint) && (
          <div
            style={{
              display: "grid",
              gap: "14px",
              padding: "0 2px 16px",
              borderBottom: "1px solid var(--ui-border)",
            }}
          >
            {(community.can_read || statusHint) && (
              <div
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: "13px",
                  fontWeight: 500,
                  lineHeight: 1.55,
                  letterSpacing: "-0.01em",
                  color: "var(--ui-muted)",
                }}
              >
                {statusHint || (canWrite ? t("communityFeedComposerHint") : t("communityFeedEmptyHint"))}
              </div>
            )}
          </div>
        )}

        {showPrimaryActions && (
          <div
            style={{
              position: canWrite && community.can_read ? "sticky" : "static",
              top: canWrite && community.can_read ? COMMUNITY_STICKY_ACTIONS_TOP : undefined,
              zIndex: canWrite && community.can_read ? 48 : "auto",
              margin: canWrite && community.can_read ? "-2px -2px 0" : 0,
              padding: canWrite && community.can_read ? "8px 2px" : 0,
              background: canWrite && community.can_read ? "var(--ui-bg-glass)" : "transparent",
              backdropFilter: canWrite && community.can_read ? "blur(14px)" : "none",
              borderBottom: canWrite && community.can_read ? "1px solid var(--ui-border)" : "none",
            }}
          >
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
              {canWrite && (
                <DetailControlButton
                  label={t("writeToCommunity")}
                  onClick={onWriteCommunity}
                  tone="primary"
                  flex={showMembershipAction ? "0 1 auto" : "1 1 100%"}
                  minWidth={showMembershipAction ? "146px" : undefined}
                />
              )}
              {showMembershipAction && (
                <DetailControlButton
                  label={membershipActionText}
                  onClick={() => {
                    if (canLeave) {
                      onLeaveCommunity(community.id)
                      return
                    }

                    if (community.membership_status === "none") {
                      onJoinCommunity(community.id)
                    }
                  }}
                  disabled={pendingMembershipAction}
                  flex={canWrite ? "0 1 auto" : "1 1 100%"}
                  minWidth={canWrite ? "112px" : undefined}
                />
              )}
            </div>
          </div>
        )}

        {community.can_read && (
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: "12px",
              padding: "0 2px",
            }}
          >
            <div style={{ fontSize: "15px", fontWeight: 780, letterSpacing: "-0.02em", color: "var(--ui-text)" }}>
              {t("communityFeedTitle")}
            </div>
            <div
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "12px",
                fontWeight: 500,
                color: "var(--ui-muted)",
                letterSpacing: "-0.01em",
              }}
            >
              {t("communityPostsCount", { count: community.posts_count })}
            </div>
          </div>
        )}

        {showRequests && community.can_manage_requests && (
          <div
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 230,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "24px 18px",
              background: "rgba(0, 0, 0, 0.56)",
              backdropFilter: "blur(10px)",
            }}
          >
            <div
              style={{
                width: "min(100%, 460px)",
                maxHeight: "calc(100dvh - 48px)",
                overflowY: "auto",
                borderRadius: "28px",
                border: "1px solid var(--ui-border)",
                background: "var(--ui-panel-strong)",
                boxShadow: "0 28px 80px -44px rgba(0, 0, 0, 0.62)",
                padding: "20px",
              }}
            >
              <div style={{ display: "grid", gap: "16px" }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "12px" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ marginBottom: "8px", fontSize: "17px", fontWeight: 800, letterSpacing: "-0.03em" }}>
                      {t("communityModeration")}
                    </div>
                    <div style={{ fontSize: "13px", lineHeight: 1.6, color: "var(--ui-muted-2)" }}>
                      {community.can_manage_roles ? t("communityModerationHintOwner") : t("communityModerationHintModerator")}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleRequests}
                    style={{
                      minHeight: "36px",
                      minWidth: "36px",
                      padding: "0 12px",
                      borderRadius: "999px",
                      border: "1px solid var(--ui-border-strongest)",
                      background: "transparent",
                      color: "var(--ui-text)",
                      fontFamily: "var(--font-sans)",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    ×
                  </button>
                </div>

                {canEditCommunity && (
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={() => {
                        onToggleRequests()
                        setShowEditCommunity(true)
                      }}
                      style={{
                        minHeight: "40px",
                        padding: "9px 12px",
                        borderRadius: "999px",
                        border: "1px solid var(--ui-border-strongest)",
                        background: "transparent",
                        color: "var(--ui-text)",
                        fontFamily: "var(--font-sans)",
                        cursor: "pointer",
                      }}
                    >
                      <AdaptiveCommunityLabel
                        label={t("communityEditCommunity")}
                        maxFontSize={12}
                        minFontSize={10}
                        targetLength={18}
                        style={{ fontWeight: 700, color: "inherit" }}
                      />
                    </button>
                  </div>
                )}

                <div style={{ display: "grid", gap: "14px" }}>
              <div
                style={{
                  padding: "14px",
                  borderRadius: "18px",
                  border: "1px solid var(--ui-border)",
                  background: "var(--ui-surface)",
                }}
              >
                <div style={{ marginBottom: "12px", fontSize: "14px", fontWeight: 800, letterSpacing: "-0.02em" }}>
                  {t("communityRequests")}
                </div>
                {requestsErrorMessage ? (
                  <div style={{ display: "grid", gap: "10px" }}>
                    <div style={{ color: "var(--ui-muted-2)", fontSize: "14px", lineHeight: 1.6 }}>
                      {requestsErrorMessage || t("communityRequestsLoadFailed")}
                    </div>
                    {onRetryRequests && (
                      <button
                        type="button"
                        onClick={onRetryRequests}
                        style={{
                          width: "fit-content",
                          minHeight: "40px",
                          padding: "9px 12px",
                          borderRadius: "999px",
                          border: "1px solid var(--ui-border-strongest)",
                          background: "transparent",
                          color: "var(--ui-text)",
                          fontFamily: "var(--font-sans)",
                          cursor: "pointer",
                        }}
                      >
                        <AdaptiveCommunityLabel
                          label={t("tryAgain")}
                          maxFontSize={12}
                          minFontSize={10.5}
                          targetLength={12}
                          style={{ fontWeight: 700, color: "inherit" }}
                        />
                      </button>
                    )}
                  </div>
                ) : isRequestsLoading ? (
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
                        <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
                          <UserAvatar
                            src={request.user.avatar_url}
                            initials={request.user.avatar_initials}
                            color={request.user.avatar_color}
                            size={40}
                            alt={request.user.display_name}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: "14px", fontWeight: 700 }}>{request.user.display_name}</div>
                            <div
                              style={{
                                marginTop: "4px",
                                fontSize: "12px",
                                color: "var(--ui-muted)",
                                fontFamily: "var(--font-sans)",
                                letterSpacing: "-0.01em",
                              }}
                            >
                              @{request.user.username}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            onClick={() => onResolveRequest(request.user.id, "decline")}
                            disabled={Boolean(resolvingRequests[request.user.id])}
                            style={{
                              minHeight: "40px",
                              padding: "9px 12px",
                              borderRadius: "999px",
                              border: "1px solid var(--ui-border-strongest)",
                              background: "transparent",
                              color: "var(--ui-text)",
                              fontFamily: "var(--font-sans)",
                              cursor: "pointer",
                            }}
                          >
                            <AdaptiveCommunityLabel
                              label={t("decline")}
                              maxFontSize={12}
                              minFontSize={10.5}
                              targetLength={12}
                              style={{ fontWeight: 700, color: "inherit" }}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => onResolveRequest(request.user.id, "approve")}
                            disabled={Boolean(resolvingRequests[request.user.id])}
                            style={{
                              minHeight: "40px",
                              padding: "9px 12px",
                              borderRadius: "999px",
                              border: "none",
                              background: "var(--ui-primary)",
                              color: "#fff",
                              fontFamily: "var(--font-sans)",
                              cursor: "pointer",
                            }}
                          >
                            <AdaptiveCommunityLabel
                              label={t("approve")}
                              maxFontSize={12}
                              minFontSize={10.5}
                              targetLength={12}
                              style={{ fontWeight: 700, color: "inherit" }}
                            />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div
                style={{
                  padding: "14px",
                  borderRadius: "18px",
                  border: "1px solid var(--ui-border)",
                  background: "var(--ui-surface)",
                }}
              >
                <div style={{ marginBottom: "12px", fontSize: "14px", fontWeight: 800, letterSpacing: "-0.02em" }}>
                  {t("communityMembers")}
                </div>
                {membersErrorMessage ? (
                  <div style={{ display: "grid", gap: "10px" }}>
                    <div style={{ color: "var(--ui-muted-2)", fontSize: "14px", lineHeight: 1.6 }}>
                      {membersErrorMessage || t("communityMembersLoadFailed")}
                    </div>
                    {onRetryMembers && (
                      <button
                        type="button"
                        onClick={onRetryMembers}
                        style={{
                          width: "fit-content",
                          minHeight: "40px",
                          padding: "9px 12px",
                          borderRadius: "999px",
                          border: "1px solid var(--ui-border-strongest)",
                          background: "transparent",
                          color: "var(--ui-text)",
                          fontFamily: "var(--font-sans)",
                          cursor: "pointer",
                        }}
                      >
                        <AdaptiveCommunityLabel
                          label={t("tryAgain")}
                          maxFontSize={12}
                          minFontSize={10.5}
                          targetLength={12}
                          style={{ fontWeight: 700, color: "inherit" }}
                        />
                      </button>
                    )}
                  </div>
                ) : isMembersLoading ? (
                  <div style={{ color: "var(--ui-muted-2)", fontSize: "14px" }}>{t("loading")}</div>
                ) : sortedMembers.length === 0 ? (
                  <div style={{ color: "var(--ui-muted-2)", fontSize: "14px" }}>{t("communityNoMembers")}</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                    {sortedMembers.map((member) => {
                      const isRolePending = Boolean(pendingRoleChanges[member.user.id])
                      const canToggleRole =
                        community.can_manage_roles
                        && member.role !== "owner"
                      const nextRole = member.role === "moderator" ? "member" : "moderator"

                      return (
                        <div
                          key={member.user.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "12px",
                            padding: "12px 0",
                            borderBottom: "1px solid var(--ui-border)",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
                            <UserAvatar
                              src={member.user.avatar_url}
                              initials={member.user.avatar_initials}
                              color={member.user.avatar_color}
                              size={40}
                                  alt={member.user.display_name}
                                />
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: "14px", fontWeight: 700 }}>{member.user.display_name}</div>
                                  <div
                                    style={{
                                      marginTop: "4px",
                                      fontSize: "12px",
                                      color: "var(--ui-muted)",
                                      fontFamily: "var(--font-sans)",
                                      letterSpacing: "-0.01em",
                                    }}
                                  >
                                    @{member.user.username}
                                  </div>
                                </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                minHeight: "28px",
                                padding: "0 12px",
                                borderRadius: "999px",
                                background: "var(--ui-panel)",
                                color: "var(--ui-text)",
                                fontSize: "11px",
                                fontWeight: 700,
                                letterSpacing: "0.04em",
                                textTransform: "uppercase",
                              }}
                            >
                              <AdaptiveCommunityLabel
                                label={roleLabel(member.role, t)}
                                maxFontSize={11}
                                minFontSize={9.5}
                                targetLength={11}
                                style={{ fontWeight: 700, color: "inherit" }}
                              />
                            </span>
                            {canToggleRole && (
                              <button
                                type="button"
                                onClick={() => onChangeMemberRole(member.user.id, nextRole)}
                                disabled={isRolePending}
                                style={{
                                  minHeight: "40px",
                                  padding: "9px 12px",
                                  borderRadius: "999px",
                                  border: "1px solid var(--ui-border-strongest)",
                                  background: "transparent",
                                  color: "var(--ui-text)",
                                  fontFamily: "var(--font-sans)",
                                  cursor: "pointer",
                                  opacity: isRolePending ? 0.65 : 1,
                                }}
                              >
                                <AdaptiveCommunityLabel
                                  label={isRolePending
                                    ? t("loading")
                                    : member.role === "moderator"
                                      ? t("communityDemoteModerator")
                                      : t("communityPromoteModerator")}
                                  maxFontSize={12}
                                  minFontSize={10}
                                  targetLength={14}
                                  style={{ fontWeight: 700, color: "inherit" }}
                                />
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {canModeratePosts && (
                <div
                  style={{
                    padding: "14px",
                    borderRadius: "18px",
                    border: "1px solid var(--ui-border)",
                    background: "var(--ui-surface)",
                  }}
                >
                  <div style={{ marginBottom: "12px", fontSize: "14px", fontWeight: 800, letterSpacing: "-0.02em" }}>
                    {t("communityModerationPosts")}
                  </div>
                  {postsErrorMessage ? (
                    <div style={{ color: "var(--ui-muted-2)", fontSize: "14px", lineHeight: 1.6 }}>
                      {postsErrorMessage || t("communityPostsLoadFailed")}
                    </div>
                  ) : isPostsLoading ? (
                    <div style={{ color: "var(--ui-muted-2)", fontSize: "14px" }}>{t("loading")}</div>
                  ) : moderationPosts.length === 0 ? (
                    <div style={{ color: "var(--ui-muted-2)", fontSize: "14px", lineHeight: 1.6 }}>
                      {t("communityNoPostsToModerate")}
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                      {moderationPosts.map((post) => (
                        <div
                          key={post.id}
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            justifyContent: "space-between",
                            gap: "12px",
                            padding: "12px 0",
                            borderBottom: "1px solid var(--ui-border)",
                          }}
                        >
                          <div style={{ minWidth: 0, display: "grid", gap: "4px", flex: 1 }}>
                            <div style={{ fontSize: "14px", fontWeight: 700, color: "var(--ui-text)" }}>
                              {post.display_name}
                            </div>
                            <div
                              style={{
                                fontSize: "12px",
                                color: "var(--ui-muted)",
                                fontFamily: "var(--font-sans)",
                                letterSpacing: "-0.01em",
                              }}
                            >
                              @{post.username}
                            </div>
                            <div
                              style={{
                                fontSize: "13px",
                                lineHeight: 1.55,
                                color: "var(--ui-muted-2)",
                                letterSpacing: "-0.01em",
                                overflow: "hidden",
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                              }}
                            >
                              {post.content.trim() || t("communityModerationMediaOnlyPost")}
                            </div>
                          </div>
                          {onDelete && (
                            <button
                              type="button"
                              onClick={() => onDelete(post.id)}
                              style={{
                                minHeight: "40px",
                                padding: "9px 12px",
                                borderRadius: "999px",
                                border: "1px solid rgba(255, 112, 122, 0.28)",
                                background: "transparent",
                                color: "#ff9ba3",
                                fontFamily: "var(--font-sans)",
                                cursor: "pointer",
                                flexShrink: 0,
                              }}
                            >
                              <AdaptiveCommunityLabel
                                label={t("deletePostAction")}
                                maxFontSize={12}
                                minFontSize={10}
                                targetLength={14}
                                style={{ fontWeight: 700, color: "inherit" }}
                              />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
                </div>

                {canEditCommunity && (
                  <div style={{ paddingTop: "8px" }}>
                    <button
                      type="button"
                      onClick={() => {
                        void handleDeleteCommunity()
                      }}
                      disabled={deletingCommunity}
                      style={{
                        minHeight: "40px",
                        padding: "9px 12px",
                        borderRadius: "999px",
                        border: "1px solid rgba(255, 112, 122, 0.28)",
                        background: "transparent",
                        color: "#ff9ba3",
                        fontFamily: "var(--font-sans)",
                        cursor: deletingCommunity ? "default" : "pointer",
                        opacity: deletingCommunity ? 0.7 : 1,
                      }}
                    >
                      <AdaptiveCommunityLabel
                        label={deletingCommunity ? t("deletingCommunity") : t("communityDeleteCommunity")}
                        maxFontSize={12}
                        minFontSize={9.5}
                        targetLength={18}
                        style={{ fontWeight: 700, color: "inherit" }}
                      />
                    </button>
                  </div>
                )}
              </div>
            </div>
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
            {statusHint || t("communityPrivateContent")}
          </div>
        ) : postsErrorMessage ? (
          <div
            style={{
              marginTop: "16px",
              padding: "24px 18px",
              borderRadius: "22px",
              border: "1px solid var(--ui-border)",
              background: "var(--ui-panel)",
              display: "grid",
              gap: "10px",
            }}
          >
            <div style={{ color: "var(--ui-muted-2)", fontSize: "14px", lineHeight: 1.6 }}>
              {postsErrorMessage || t("communityPostsLoadFailed")}
            </div>
            {onRetryPosts && (
                <button
                  type="button"
                  onClick={onRetryPosts}
                  style={{
                    width: "fit-content",
                    minHeight: "40px",
                    padding: "10px 14px",
                    borderRadius: "999px",
                    border: "1px solid var(--ui-border-strongest)",
                    background: "transparent",
                    color: "var(--ui-text)",
                    fontFamily: "var(--font-sans)",
                    cursor: "pointer",
                  }}
                >
                  <AdaptiveCommunityLabel
                    label={t("tryAgain")}
                    maxFontSize={12}
                    minFontSize={10.5}
                    targetLength={12}
                    style={{ fontWeight: 700, color: "inherit" }}
                  />
                </button>
              )}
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
                      <div style={{ fontSize: "15px", fontWeight: 700, color: "var(--ui-text)", letterSpacing: "-0.02em" }}>
                        {isPostsLoading ? t("loading") : t("communityNoPosts")}
                      </div>
                      {!isPostsLoading && (
                        <div style={{ marginTop: "8px", lineHeight: 1.6 }}>
                          {t("communityFeedEmptyHint")}
                        </div>
                      )}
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
      </div>

      {pendingBannerCrop && (
        <ImageCropModal
          mode="banner"
          src={pendingBannerCrop.objectUrl}
          labels={{
            adjustPhoto: t("adjustPhoto"),
            adjustBanner: t("adjustBanner"),
            zoom: t("zoom"),
            loading: t("loading"),
            cancel: t("cancel"),
            usePhoto: t("usePhoto"),
            useBanner: t("useBanner"),
            zoomOut: t("zoomOut"),
            zoomIn: t("zoomIn"),
          }}
          onClose={handleBannerCropClose}
          onApply={(file) => {
            void handleBannerCropApply(file)
          }}
        />
      )}

      {showEditCommunity && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 220,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px 18px",
            background: "rgba(0, 0, 0, 0.56)",
            backdropFilter: "blur(10px)",
          }}
        >
          <div
            style={{
              width: "min(100%, 420px)",
              maxHeight: "calc(100dvh - 48px)",
              overflowY: "auto",
              borderRadius: "28px",
              border: "1px solid var(--ui-border)",
              background: "var(--ui-panel-strong)",
              boxShadow: "0 28px 80px -44px rgba(0, 0, 0, 0.62)",
              padding: "20px",
            }}
          >
            <div style={{ display: "grid", gap: "14px" }}>
              <div>
                <div style={{ fontSize: "17px", fontWeight: 800, letterSpacing: "-0.03em", color: "var(--ui-text)" }}>
                  {t("communityEditCommunityTitle")}
                </div>
                <div style={{ marginTop: "8px", fontSize: "13px", lineHeight: 1.6, color: "var(--ui-muted-2)" }}>
                  {t("communityModerationHintOwner")}
                </div>
              </div>

              <input
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
                placeholder={t("communityNamePlaceholder")}
                style={{
                  width: "100%",
                  padding: "13px 14px",
                  borderRadius: "16px",
                  border: "1px solid var(--ui-border)",
                  background: "var(--ui-surface)",
                  color: "var(--ui-text)",
                  fontFamily: "var(--font-sans)",
                  fontSize: "14px",
                }}
              />

              <textarea
                value={editDescription}
                onChange={(event) => setEditDescription(event.target.value)}
                placeholder={t("communityDescriptionPlaceholder")}
                rows={4}
                style={{
                  width: "100%",
                  padding: "13px 14px",
                  borderRadius: "16px",
                  border: "1px solid var(--ui-border)",
                  background: "var(--ui-surface)",
                  color: "var(--ui-text)",
                  fontFamily: "var(--font-sans)",
                  fontSize: "14px",
                  resize: "vertical",
                }}
              />

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {(["public", "restricted", "private"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setEditVisibility(option)}
                    style={{
                      padding: "10px 12px",
                      borderRadius: "999px",
                      border: "1px solid var(--ui-border-strongest)",
                      background: editVisibility === option ? "var(--ui-surface-3)" : "transparent",
                      color: editVisibility === option ? "var(--ui-text)" : "var(--ui-muted)",
                      fontFamily: "var(--font-sans)",
                      fontSize: "12px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {visibilityLabel(option, t)}
                  </button>
                ))}
              </div>

              <div style={{ fontSize: "13px", lineHeight: 1.6, color: "var(--ui-muted-25)" }}>
                {visibilityDescription(editVisibility, t)}
              </div>

              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={handleEditCommunityClose}
                  style={{
                    flex: 1,
                    minWidth: "120px",
                    padding: "11px 14px",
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
                  {t("cancel")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleEditCommunitySave()
                  }}
                  disabled={savingCommunityDetails || editName.trim().length < 3}
                  style={{
                    flex: 1.2,
                    minWidth: "160px",
                    padding: "11px 14px",
                    borderRadius: "999px",
                    border: "none",
                    background: "var(--ui-primary)",
                    color: "#fff",
                    fontFamily: "var(--font-sans)",
                    fontSize: "12px",
                    fontWeight: 800,
                    cursor: savingCommunityDetails || editName.trim().length < 3 ? "default" : "pointer",
                    opacity: savingCommunityDetails || editName.trim().length < 3 ? 0.65 : 1,
                    boxShadow: "0 18px 34px -24px var(--ui-primary-shadow)",
                  }}
                >
                  {savingCommunityDetails ? t("loading") : t("save")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
