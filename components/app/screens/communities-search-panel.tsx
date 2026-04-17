"use client"

import { useMemo, useState } from "react"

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
  }) => void
  onOpenCommunity: (communityId: string) => void
  onJoinCommunity: (communityId: string) => void
  onLeaveCommunity: (communityId: string) => void
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [visibility, setVisibility] = useState<CommunitySummary["visibility"]>("public")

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

  const resetForm = () => {
    setName("")
    setDescription("")
    setVisibility("public")
    setShowCreateForm(false)
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {!trimmedSearchQuery && (
        <div
          style={{
            padding: "16px",
            borderRadius: "24px",
            border: "1px solid var(--ui-border)",
            background:
              "radial-gradient(circle at 100% 0%, var(--ui-primary-tint) 0%, transparent 32%), var(--ui-panel)",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          <div style={{ display: "grid", gap: "12px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                color: "var(--ui-muted)",
                fontFamily: "var(--font-sans)",
                fontSize: "12px",
                fontWeight: 650,
                letterSpacing: "-0.01em",
              }}
            >
              <span>/ Industry</span>
              <span>{t("discoverCommunities")}</span>
            </div>

            <div
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "19px",
                fontWeight: 780,
                lineHeight: 1.05,
                letterSpacing: "-0.03em",
                color: "var(--ui-text)",
              }}
            >
              {t("communities")}
            </div>
            <div
              style={{
                maxWidth: "30rem",
                color: "var(--ui-muted-25)",
                fontFamily: "var(--font-sans)",
                fontSize: "14px",
                fontWeight: 500,
                lineHeight: 1.58,
                letterSpacing: "-0.01em",
              }}
            >
              {t("communityValueProposition")} {t("communityValueReachHint")}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCreateForm((value) => !value)}
            style={{
              width: "100%",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "10px",
              padding: "13px 16px",
              borderRadius: "18px",
              border: "none",
              background: showCreateForm ? "var(--ui-panel-strong)" : "var(--ui-primary)",
              color: "#fff",
              fontFamily: "var(--font-sans)",
              fontSize: "13px",
              fontWeight: 800,
              cursor: "pointer",
              boxShadow: showCreateForm ? "none" : "0 18px 34px -24px var(--ui-primary-shadow)",
            }}
          >
            <span
              aria-hidden
              style={{
                display: "inline-flex",
                width: "20px",
                height: "20px",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: "999px",
                background: showCreateForm ? "var(--ui-surface-3)" : "rgba(255, 255, 255, 0.18)",
                fontSize: "14px",
                fontWeight: 700,
                lineHeight: 1,
              }}
            >
              {showCreateForm ? "×" : "+"}
            </span>
            <span>{t("createCommunity")}</span>
          </button>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {accessPills.map((label) => (
              <span
                key={label}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  minHeight: "34px",
                  padding: "0 12px",
                  borderRadius: "999px",
                  border: "1px solid var(--ui-border)",
                  background: "var(--ui-surface)",
                  color: "var(--ui-muted)",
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
            padding: "16px",
            borderRadius: "24px",
            border: "1px solid var(--ui-border)",
            background: "var(--ui-panel)",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ display: "grid", gap: "4px" }}>
            <div style={{ fontSize: "16px", fontWeight: 800, letterSpacing: "-0.03em" }}>
              {t("createCommunity")}
            </div>
            <div style={{ fontSize: "13px", lineHeight: 1.6, color: "var(--ui-muted-25)" }}>
              {t("communitiesSearchHint")}
            </div>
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
                onCreateCommunity({
                  name,
                  description,
                  visibility,
                })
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
