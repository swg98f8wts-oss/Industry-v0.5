"use client"

import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react"

import ImageCropModal from "@/components/image-crop-modal"
import { XIcon, ImageIcon } from "@/components/icons"
import { ProfileBanner } from "@/components/app/screens/profile-screen"
import { AdaptiveCommunityLabel } from "@/components/app/screens/community-ui-primitives"
import type { CommunitySummary } from "@/lib/types"

const COMMUNITY_PRIMARY_CTA_WIDTH = "148px"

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

function roleLabel(
  role: CommunitySummary["membership_role"],
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  if (role === "owner") {
    return t("communityOwner")
  }

  if (role === "moderator") {
    return t("communityModerator")
  }

  return null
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

type CommunityCardAction = {
  label: string
  onClick: () => void
  tone: "primary" | "secondary"
  disabled?: boolean
}

function ActionButton({
  label,
  onClick,
  tone,
  disabled = false,
}: CommunityCardAction) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        width: tone === "primary" ? COMMUNITY_PRIMARY_CTA_WIDTH : "auto",
        minWidth: tone === "primary" ? COMMUNITY_PRIMARY_CTA_WIDTH : "86px",
        minHeight: "42px",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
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
        targetLength={tone === "primary" ? 11 : 10}
        style={{
          fontWeight: tone === "primary" ? 800 : 700,
          color: "inherit",
        }}
      />
    </button>
  )
}

function buildCommunityActions({
  community,
  isBusy,
  onOpen,
  onJoin,
  onLeave,
  t,
}: {
  community: CommunitySummary
  isBusy: boolean
  onOpen: (communityId: string) => void
  onJoin: (communityId: string) => void
  onLeave: (communityId: string) => void
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  const openAction: CommunityCardAction = {
    label: t("communityOpen"),
    onClick: () => onOpen(community.id),
    tone: "primary",
  }

  if (community.membership_role === "owner") {
    return { primaryAction: openAction, secondaryAction: null }
  }

  if (community.membership_status === "accepted") {
    return {
      primaryAction: openAction,
      secondaryAction: {
        label: t("leaveCommunity"),
        onClick: () => onLeave(community.id),
        tone: "secondary" as const,
        disabled: isBusy,
      },
    }
  }

  if (community.membership_status === "pending") {
    return {
      primaryAction: openAction,
      secondaryAction: {
        label: t("cancelRequest"),
        onClick: () => onLeave(community.id),
        tone: "secondary" as const,
        disabled: isBusy,
      },
    }
  }

  return {
    primaryAction: {
      label: community.visibility === "public" ? t("joinCommunity") : t("requestJoin"),
      onClick: () => onJoin(community.id),
      tone: "primary" as const,
      disabled: isBusy,
    },
    secondaryAction: {
      label: t("communityOpen"),
      onClick: () => onOpen(community.id),
      tone: "secondary" as const,
    },
  }
}

function CommunityCard({
  community,
  isBusy,
  onOpen,
  onJoin,
  onLeave,
  t,
}: {
  community: CommunitySummary
  isBusy: boolean
  onOpen: (communityId: string) => void
  onJoin: (communityId: string) => void
  onLeave: (communityId: string) => void
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  const viewerRoleLabel = roleLabel(community.membership_role, t)
  const { primaryAction, secondaryAction } = buildCommunityActions({
    community,
    isBusy,
    onOpen,
    onJoin,
    onLeave,
    t,
  })

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        padding: "18px",
        borderRadius: "24px",
        border: "1px solid var(--ui-border)",
        background:
          "radial-gradient(circle at 100% 0%, var(--ui-primary-tint) 0%, transparent 24%), var(--ui-panel)",
      }}
    >
      <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
        <div style={{ minWidth: 0, flex: 1, display: "grid", gap: "8px" }}>
          <span
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "16px",
              fontWeight: 780,
              lineHeight: 1.15,
              letterSpacing: "-0.025em",
              color: "var(--ui-text)",
            }}
          >
            {community.name}
          </span>

          <div
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "14px",
              fontWeight: 500,
              lineHeight: 1.5,
              letterSpacing: "-0.01em",
              color: "var(--ui-muted-25)",
            }}
          >
            {community.description || t("communityNoDescription")}
          </div>
        </div>

        <div
          style={{
            marginLeft: "auto",
            display: "grid",
            gap: "6px",
            justifyItems: "end",
            flexShrink: 0,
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
          display: "flex",
          gap: "10px",
          flexWrap: "wrap",
          color: "var(--ui-muted-25)",
          fontFamily: "var(--font-sans)",
          fontSize: "13px",
          fontWeight: 500,
          lineHeight: 1.45,
          letterSpacing: "-0.01em",
        }}
      >
        <span>{t("communityMembersCount", { count: community.members_count })}</span>
        <span>{t("communityPostsCount", { count: community.posts_count })}</span>
      </div>

      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
        <ActionButton {...primaryAction} />
        {secondaryAction && <ActionButton {...secondaryAction} />}
      </div>
    </div>
  )
}

export default function CommunitiesSearchPanel({
  searchQuery,
  isSearching,
  myCommunities,
  discoverCommunities,
  searchResults,
  creatingCommunity,
  pendingMembershipActions,
  errorMessage,
  onRetry,
  onCreateCommunity,
  onOpenCommunity,
  onJoinCommunity,
  onLeaveCommunity,
  t,
}: {
  searchQuery: string
  isSearching: boolean
  myCommunities: CommunitySummary[]
  discoverCommunities: CommunitySummary[]
  searchResults: CommunitySummary[]
  creatingCommunity: boolean
  pendingMembershipActions: Record<string, boolean>
  errorMessage?: string | null
  onRetry?: (() => void) | null
  onCreateCommunity: (input: {
    name: string
    description: string
    visibility: CommunitySummary["visibility"]
    bannerFile?: File | null
  }) => Promise<boolean> | boolean
  onOpenCommunity: (communityId: string) => void
  onJoinCommunity: (communityId: string) => void
  onLeaveCommunity: (communityId: string) => void
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [visibility, setVisibility] = useState<CommunitySummary["visibility"]>("public")
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(null)
  const [bannerFile, setBannerFile] = useState<File | null>(null)
  const [pendingBannerCrop, setPendingBannerCrop] = useState<{ objectUrl: string } | null>(null)
  const bannerInputRef = useRef<HTMLInputElement>(null)

  const trimmedSearchQuery = searchQuery.trim()
  const accessPills = [
    t("communityAccessPublicPill"),
    t("communityAccessRestrictedPill"),
    t("communityAccessPrivatePill"),
  ]

  const sections = useMemo(() => {
    if (trimmedSearchQuery) {
      return [{ key: "results", title: t("communitySearchResults"), communities: searchResults }]
    }

    return [
      {
        key: "discover",
        title: t("discoverCommunities"),
        communities: discoverCommunities.filter((community) => community.membership_status !== "accepted"),
      },
      { key: "mine", title: t("myCommunities"), communities: myCommunities },
    ]
  }, [discoverCommunities, myCommunities, searchResults, t, trimmedSearchQuery])

  useEffect(() => {
    if (!showCreateForm || typeof document === "undefined") {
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
  }, [showCreateForm])

  useEffect(() => {
    return () => {
      if (pendingBannerCrop?.objectUrl) {
        URL.revokeObjectURL(pendingBannerCrop.objectUrl)
      }
    }
  }, [pendingBannerCrop])

  useEffect(() => {
    return () => {
      if (bannerPreviewUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(bannerPreviewUrl)
      }
    }
  }, [bannerPreviewUrl])

  const resetForm = useCallback(() => {
    if (bannerPreviewUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(bannerPreviewUrl)
    }
    setName("")
    setDescription("")
    setVisibility("public")
    setBannerPreviewUrl(null)
    setBannerFile(null)
    setPendingBannerCrop(null)
    setShowCreateForm(false)
  }, [bannerPreviewUrl])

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
    const nextPreviewUrl = URL.createObjectURL(file)
    if (bannerPreviewUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(bannerPreviewUrl)
    }
    setBannerPreviewUrl(nextPreviewUrl)
    setBannerFile(file)
    setPendingBannerCrop(null)
  }, [bannerPreviewUrl])

  const handleRemoveBanner = useCallback(() => {
    if (bannerPreviewUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(bannerPreviewUrl)
    }
    setBannerPreviewUrl(null)
    setBannerFile(null)
  }, [bannerPreviewUrl])

  const handleCreateSubmit = useCallback(async () => {
    if (creatingCommunity || name.trim().length < 3) {
      return
    }

    const created = await onCreateCommunity({
      name,
      description,
      visibility,
      bannerFile,
    })

    if (created) {
      resetForm()
    }
  }, [bannerFile, creatingCommunity, description, name, onCreateCommunity, resetForm, visibility])

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {!trimmedSearchQuery && (
        <div
          style={{
            position: "relative",
            overflow: "hidden",
            isolation: "isolate",
            maxWidth: "100%",
            touchAction: "pan-y",
            padding: "10px 0 22px",
            borderBottom: "1px solid var(--ui-border)",
            display: "grid",
            gap: "18px",
          }}
        >
          <div
            aria-hidden
            style={{
              position: "absolute",
              width: "284px",
              height: "284px",
              left: "-96px",
              top: "-84px",
              borderRadius: "999px",
              background: "radial-gradient(circle, rgba(29, 155, 240, 0.22) 0%, rgba(29, 155, 240, 0.08) 34%, transparent 76%)",
              filter: "blur(38px)",
              opacity: 0.72,
              animation: "communityAmbientGlow 22s ease-in-out infinite alternate",
              pointerEvents: "none",
            }}
          />
          <div
            aria-hidden
            style={{
              position: "absolute",
              width: "238px",
              height: "238px",
              right: "-54px",
              top: "-52px",
              borderRadius: "999px",
              background: "radial-gradient(circle, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.03) 32%, transparent 76%)",
              filter: "blur(34px)",
              opacity: 0.28,
              animation: "communityAmbientSweep 30s ease-in-out infinite alternate",
              pointerEvents: "none",
            }}
          />
          <div
            aria-hidden
            style={{
              position: "absolute",
              width: "262px",
              height: "262px",
              left: "28%",
              bottom: "-138px",
              borderRadius: "999px",
              background: "radial-gradient(circle, rgba(29, 155, 240, 0.12) 0%, rgba(255, 255, 255, 0.04) 32%, transparent 74%)",
              filter: "blur(44px)",
              opacity: 0.24,
              animation: "communityAmbientMesh 26s ease-in-out infinite alternate",
              pointerEvents: "none",
            }}
          />
          <div
            aria-hidden
            style={{
              position: "absolute",
              width: "180px",
              height: "180px",
              right: "8%",
              bottom: "-58px",
              borderRadius: "999px",
              background: "radial-gradient(circle, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.03) 30%, transparent 70%)",
              filter: "blur(26px)",
              opacity: 0.18,
              animation: "communityAmbientGlow 20s ease-in-out infinite alternate-reverse",
              mixBlendMode: "screen",
              pointerEvents: "none",
            }}
          />
          <div
            aria-hidden
            style={{
              position: "absolute",
              left: "10%",
              right: "16%",
              top: "68px",
              height: "1px",
              background: "linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.12) 30%, rgba(29, 155, 240, 0.14) 58%, transparent 100%)",
              opacity: 0.28,
              filter: "blur(1px)",
              pointerEvents: "none",
            }}
          />

          <div
            style={{
              position: "relative",
              zIndex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "16px",
              color: "var(--ui-muted)",
              fontFamily: "var(--font-sans)",
              fontSize: "12px",
              fontWeight: 650,
              letterSpacing: "-0.01em",
            }}
          >
            <div style={{ display: "inline-flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
              <span>/ Industry</span>
            </div>
            <span
              style={{
                marginLeft: "auto",
                minWidth: 0,
                color: "var(--ui-muted-25)",
                fontSize: "11px",
                fontWeight: 600,
                letterSpacing: "-0.01em",
                textAlign: "right",
                whiteSpace: "nowrap",
              }}
            >
              {t("communityIntroEyebrow")}
            </span>
          </div>

          <div style={{ position: "relative", zIndex: 1, display: "grid", gap: "14px" }}>
            <div
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "24px",
                fontWeight: 800,
                lineHeight: 0.98,
                letterSpacing: "-0.045em",
                color: "var(--ui-text)",
                textShadow: "0 12px 34px rgba(0, 0, 0, 0.34)",
              }}
            >
              {t("communities")}
            </div>

            <div
              style={{
                maxWidth: "33rem",
                color: "var(--ui-text-strong)",
                fontFamily: "var(--font-sans)",
                fontSize: "14px",
                fontWeight: 520,
                lineHeight: 1.6,
                letterSpacing: "-0.01em",
              }}
            >
              {t("communityValueProposition")} {t("communityValueReachHint")}
            </div>

            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              style={{
                width: "100%",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "10px",
                minHeight: "56px",
                padding: "0 18px",
                borderRadius: "999px",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                background: "linear-gradient(135deg, #1794ea 0%, #2ea7ff 44%, #67c4ff 100%)",
                color: "#fff",
                fontFamily: "var(--font-sans)",
                fontSize: "13px",
                fontWeight: 800,
                cursor: "pointer",
                boxShadow: "0 24px 44px -24px var(--ui-primary-shadow), inset 0 1px 0 rgba(255, 255, 255, 0.24)",
              }}
            >
              <span
                aria-hidden
                style={{
                  display: "inline-flex",
                  width: "24px",
                  height: "24px",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: "999px",
                  background: "rgba(255, 255, 255, 0.18)",
                  fontSize: "15px",
                  fontWeight: 700,
                  lineHeight: 1,
                }}
              >
                +
              </span>
              <AdaptiveCommunityLabel
                label={t("createCommunity")}
                maxFontSize={13}
                minFontSize={10.5}
                targetLength={24}
                style={{ fontWeight: 800, color: "inherit" }}
              />
            </button>
          </div>

          <div style={{ position: "relative", zIndex: 1, display: "grid", gap: "10px", justifyItems: "start" }}>
            {accessPills.map((label) => (
              <span
                key={label}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  minHeight: "36px",
                  padding: "0 13px",
                  borderRadius: "999px",
                  border: "1px solid var(--ui-border)",
                  background: "var(--ui-surface-1)",
                  color: "var(--ui-text-strong)",
                  boxShadow: "inset 0 1px 0 var(--ui-border)",
                  backdropFilter: "blur(12px)",
                  fontFamily: "var(--font-sans)",
                  fontSize: "12px",
                  fontWeight: 650,
                  lineHeight: 1.1,
                  letterSpacing: "-0.01em",
                }}
              >
                <AdaptiveCommunityLabel
                  label={label}
                  maxFontSize={12}
                  minFontSize={10}
                  targetLength={18}
                  style={{ fontWeight: 650, color: "inherit" }}
                />
              </span>
            ))}
          </div>
        </div>
      )}

      {errorMessage && (
        <div
          style={{
            padding: "14px 16px",
            borderRadius: "18px",
            border: "1px solid var(--ui-border)",
            background: "var(--ui-panel)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ fontSize: "14px", color: "var(--ui-muted-25)", lineHeight: 1.6 }}>
            {errorMessage}
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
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
              {t("tryAgain")}
            </button>
          )}
        </div>
      )}

      {showCreateForm && !trimmedSearchQuery && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 320,
            background: "var(--ui-overlay)",
            backdropFilter: "blur(8px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={resetForm}
        >
          <div
            style={{
              width: "min(560px, 100%)",
              maxHeight: "min(90dvh, 760px)",
              overflowY: "auto",
              padding: "18px",
              borderRadius: "28px",
              border: "1px solid var(--ui-border-strong)",
              background: "var(--ui-panel)",
              boxShadow: "0 30px 90px -40px var(--ui-shadow)",
              display: "grid",
              gap: "16px",
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
              <div style={{ display: "grid", gap: "4px", minWidth: 0 }}>
                <div style={{ fontSize: "18px", fontWeight: 800, letterSpacing: "-0.04em", color: "var(--ui-text)" }}>
                  {t("createCommunity")}
                </div>
                <div style={{ fontSize: "13px", lineHeight: 1.55, color: "var(--ui-muted-25)" }}>
                  {t("communitiesSearchHint")}
                </div>
              </div>
              <button
                type="button"
                onClick={resetForm}
                style={{
                  width: 34,
                  height: 34,
                  flexShrink: 0,
                  borderRadius: "999px",
                  border: "none",
                  background: "var(--ui-surface)",
                  color: "var(--ui-text)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <XIcon size={16} />
              </button>
            </div>

            <div style={{ display: "grid", gap: "10px" }}>
              <div
                style={{
                  position: "relative",
                  overflow: "hidden",
                  borderRadius: "22px",
                  border: "1px solid var(--ui-border)",
                  background: "var(--ui-surface-1)",
                }}
              >
                <ProfileBanner
                  url={bannerPreviewUrl}
                  allowBlob
                  seed={name.trim() || "community"}
                  height={164}
                />
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: "linear-gradient(180deg, rgba(0, 0, 0, 0.02) 0%, rgba(0, 0, 0, 0.42) 100%)",
                    pointerEvents: "none",
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    left: "16px",
                    right: "16px",
                    bottom: "14px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                  }}
                >
                  <div style={{ color: "#fff", minWidth: 0, paddingRight: "8px" }}>
                    <div style={{ fontSize: "14px", fontWeight: 780, letterSpacing: "-0.02em" }}>
                      {bannerPreviewUrl ? t("adjustBanner") : t("uploadBanner")}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => bannerInputRef.current?.click()}
                    style={{
                      minWidth: "188px",
                      minHeight: "42px",
                      padding: "0 16px",
                      borderRadius: "999px",
                      border: "1px solid rgba(255, 255, 255, 0.14)",
                      background: "rgba(8, 8, 10, 0.42)",
                      color: "#fff",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "8px",
                      cursor: "pointer",
                      backdropFilter: "blur(10px)",
                      boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.08)",
                    }}
                  >
                    <ImageIcon size={16} />
                    <span style={{ fontSize: "12px", fontWeight: 700, whiteSpace: "nowrap" }}>
                      {bannerPreviewUrl ? t("adjustBanner") : t("uploadBanner")}
                    </span>
                  </button>
                </div>
              </div>

              <input
                ref={bannerInputRef}
                type="file"
                accept="image/*"
                onChange={handleBannerFileSelect}
                style={{ display: "none" }}
              />

              {bannerPreviewUrl && (
                <button
                  type="button"
                  onClick={handleRemoveBanner}
                  style={{
                    alignSelf: "flex-start",
                    minHeight: "34px",
                    padding: "0 12px",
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
                  {t("removeBanner")}
                </button>
              )}
            </div>

            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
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
              value={description}
              onChange={(event) => setDescription(event.target.value)}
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
                  onClick={() => setVisibility(option)}
                  style={{
                    padding: "10px 12px",
                    borderRadius: "999px",
                    border: "1px solid var(--ui-border-strongest)",
                    background: visibility === option ? "var(--ui-surface-3)" : "transparent",
                    color: visibility === option ? "var(--ui-text)" : "var(--ui-muted)",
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
              {visibilityDescription(visibility, t)}
            </div>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={resetForm}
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
                  void handleCreateSubmit()
                }}
                disabled={creatingCommunity || name.trim().length < 3}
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
                  cursor: creatingCommunity || name.trim().length < 3 ? "default" : "pointer",
                  opacity: creatingCommunity || name.trim().length < 3 ? 0.65 : 1,
                  boxShadow: "0 18px 34px -24px var(--ui-primary-shadow)",
                }}
              >
                {creatingCommunity ? t("creatingCommunity") : t("createCommunityCta")}
              </button>
            </div>
          </div>
        </div>
      )}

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
          onApply={handleBannerCropApply}
        />
      )}

      {sections.map((section) => (
        <div key={section.key} style={{ display: "grid", gap: "10px" }}>
          {!trimmedSearchQuery && (
            <div style={{ marginTop: section.key === "mine" ? "2px" : 0, fontSize: "15px", fontWeight: 800, letterSpacing: "-0.03em" }}>
              {section.title}
            </div>
          )}

          {section.communities.length === 0 ? (
            <div
              style={{
                padding: "24px 18px",
                borderRadius: "18px",
                border: "1px solid var(--ui-border)",
                background: "var(--ui-panel)",
                color: "var(--ui-muted-25)",
                fontSize: "14px",
                lineHeight: 1.6,
              }}
            >
              {trimmedSearchQuery
                ? isSearching
                  ? t("searching")
                  : t("communityNoSearchResults", { query: trimmedSearchQuery })
                : section.key === "mine"
                  ? t("communityNoMemberships")
                  : t("communityNoDiscover")}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {section.communities.map((community) => (
                <CommunityCard
                  key={community.id}
                  community={community}
                  isBusy={Boolean(pendingMembershipActions[community.id])}
                  onOpen={onOpenCommunity}
                  onJoin={onJoinCommunity}
                  onLeave={onLeaveCommunity}
                  t={t}
                />
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
