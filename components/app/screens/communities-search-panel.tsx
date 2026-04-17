"use client"

import { useMemo, useState } from "react"

import type { CommunitySummary } from "@/lib/types"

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

function membershipCtaLabel(
  community: CommunitySummary,
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  if (community.membership_role === "owner") {
    return t("communityOwner")
  }

  if (community.membership_status === "accepted") {
    return t("joinedCommunity")
  }

  if (community.membership_status === "pending") {
    return t("pendingRequest")
  }

  return community.visibility === "public"
    ? t("joinCommunity")
    : t("requestJoin")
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
  const canLeave = community.membership_role !== "owner" && community.membership_status !== "none"

  return (
    <button
      type="button"
      onClick={() => onOpen(community.id)}
      style={{
        width: "100%",
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        padding: "16px",
        borderRadius: "20px",
        border: "1px solid var(--ui-border)",
        background: "var(--ui-panel)",
        cursor: "pointer",
        textAlign: "left",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "6px" }}>
            <span style={{ fontSize: "16px", fontWeight: 800, letterSpacing: "-0.03em", color: "var(--ui-text)" }}>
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
          <div style={{ fontSize: "14px", lineHeight: 1.6, color: "var(--ui-muted-2)" }}>
            {community.description || t("communityNoDescription")}
          </div>
        </div>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            if (canLeave) {
              onLeave(community.id)
              return
            }

            if (community.membership_status === "none") {
              onJoin(community.id)
            }
          }}
          disabled={isBusy || community.membership_role === "owner" || community.membership_status === "accepted"}
          style={{
            minWidth: "92px",
            padding: "10px 14px",
            borderRadius: "999px",
            border: "1px solid var(--ui-border-strongest)",
            background:
              community.membership_status === "none"
                ? "var(--ui-primary)"
                : "transparent",
            color:
              community.membership_status === "none"
                ? "#fff"
                : "var(--ui-text)",
            fontFamily: "var(--font-sans)",
            fontSize: "12px",
            fontWeight: 700,
            cursor:
              isBusy || community.membership_role === "owner" || community.membership_status === "accepted"
                ? "default"
                : "pointer",
            opacity: isBusy ? 0.65 : 1,
          }}
        >
          {isBusy ? t("loading") : membershipCtaLabel(community, t)}
        </button>
      </div>

      <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", color: "var(--ui-muted)", fontSize: "12px", fontFamily: "var(--font-mono)" }}>
        <span>{t("communityMembersCount", { count: community.members_count })}</span>
        <span>{t("communityPostsCount", { count: community.posts_count })}</span>
        <span>{t("communityOwnerBy", { name: community.owner_display_name || community.owner_username || "Industry" })}</span>
      </div>
    </button>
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
  const sections = useMemo(() => {
    if (trimmedSearchQuery) {
      return [{ key: "results", title: t("communitySearchResults"), communities: searchResults }]
    }

    return [
      { key: "mine", title: t("myCommunities"), communities: myCommunities },
      {
        key: "discover",
        title: t("discoverCommunities"),
        communities: discoverCommunities.filter((community) => community.membership_status !== "accepted"),
      },
    ]
  }, [discoverCommunities, myCommunities, searchResults, t, trimmedSearchQuery])

  const resetForm = () => {
    setName("")
    setDescription("")
    setVisibility("public")
    setShowCreateForm(false)
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <div style={{ fontSize: "18px", fontWeight: 800, letterSpacing: "-0.04em" }}>
            {t("communities")}
          </div>
          <div style={{ marginTop: "4px", fontSize: "13px", color: "var(--ui-muted-2)", lineHeight: 1.5 }}>
            {t("communitiesSearchHint")}
          </div>
        </div>
        {!trimmedSearchQuery && (
          <button
            type="button"
            onClick={() => setShowCreateForm((value) => !value)}
            style={{
              padding: "10px 14px",
              borderRadius: "999px",
              border: "1px solid var(--ui-border-strongest)",
              background: showCreateForm ? "var(--ui-surface-2)" : "transparent",
              color: "var(--ui-text)",
              fontFamily: "var(--font-sans)",
              fontSize: "12px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {t("createCommunity")}
          </button>
        )}
      </div>

      {showCreateForm && !trimmedSearchQuery && (
        <div
          style={{
            padding: "16px",
            borderRadius: "22px",
            border: "1px solid var(--ui-border)",
            background: "var(--ui-panel)",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ fontSize: "16px", fontWeight: 800, letterSpacing: "-0.03em" }}>
            {t("createCommunity")}
          </div>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t("communityNamePlaceholder")}
            style={{
              width: "100%",
              padding: "12px 14px",
              borderRadius: "14px",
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
              padding: "12px 14px",
              borderRadius: "14px",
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
                  background: visibility === option ? "var(--ui-surface-2)" : "transparent",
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
          <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={resetForm}
              style={{
                padding: "10px 14px",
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
                padding: "10px 14px",
                borderRadius: "999px",
                border: "none",
                background: "var(--ui-primary)",
                color: "#fff",
                fontFamily: "var(--font-sans)",
                fontSize: "12px",
                fontWeight: 700,
                cursor: creatingCommunity || name.trim().length < 3 ? "default" : "pointer",
                opacity: creatingCommunity || name.trim().length < 3 ? 0.65 : 1,
              }}
            >
              {creatingCommunity ? t("creatingCommunity") : t("createCommunityCta")}
            </button>
          </div>
        </div>
      )}

      {sections.map((section) => (
        <div key={section.key}>
          {!trimmedSearchQuery && (
            <div style={{ marginBottom: "10px", fontSize: "15px", fontWeight: 800, letterSpacing: "-0.03em" }}>
              {section.title}
            </div>
          )}

          {section.communities.length === 0 ? (
            <div
              style={{
                padding: "28px 18px",
                borderRadius: "18px",
                border: "1px solid var(--ui-border)",
                background: "var(--ui-panel)",
                color: "var(--ui-muted-2)",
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
