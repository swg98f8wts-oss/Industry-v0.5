"use client"

import type { ReactNode } from "react"

import UserAvatar from "@/components/user-avatar"
import { BellIcon } from "@/components/icons"
import type { PostLabels } from "@/components/post-card"
import PostStream from "@/components/app/post-stream"
import type { ProfileTab } from "@/components/app/types"
import type { Post, User } from "@/lib/types"
import { sanitizeRenderableMediaUrl } from "@/lib/media-url"

type ProfileBannerProps = {
  url?: string | null
  seed?: string | null
  height?: number
  allowBlob?: boolean
}

type ProfileStatItemProps = {
  value: number
  label: string
  onClick?: () => void
  borderLeft?: boolean
}

type ProfileActionButtonProps = {
  children: ReactNode
  onClick: () => void
  tone?: "ghost" | "primary" | "danger"
  iconOnly?: boolean
  stretch?: boolean
  title?: string
}

export const PROFILE_AVATAR_SIZE = 84
export const PROFILE_BANNER_HEIGHT = 132
export const PROFILE_HERO_OVERLAP = -42

const PROFILE_BANNER_PALETTES = [
  {
    base: "linear-gradient(135deg, rgba(7, 16, 28, 1) 0%, rgba(17, 33, 56, 1) 42%, rgba(17, 16, 35, 1) 100%)",
    glowA: "rgba(29, 155, 240, 0.28)",
    glowB: "rgba(112, 73, 255, 0.22)",
    sheen: "rgba(255, 255, 255, 0.08)",
  },
  {
    base: "linear-gradient(135deg, rgba(10, 14, 26, 1) 0%, rgba(22, 44, 42, 1) 44%, rgba(20, 22, 34, 1) 100%)",
    glowA: "rgba(52, 211, 153, 0.24)",
    glowB: "rgba(29, 155, 240, 0.18)",
    sheen: "rgba(255, 255, 255, 0.08)",
  },
  {
    base: "linear-gradient(135deg, rgba(13, 14, 24, 1) 0%, rgba(42, 24, 44, 1) 46%, rgba(18, 20, 35, 1) 100%)",
    glowA: "rgba(168, 85, 247, 0.22)",
    glowB: "rgba(244, 114, 182, 0.16)",
    sheen: "rgba(255, 255, 255, 0.08)",
  },
  {
    base: "linear-gradient(135deg, rgba(12, 13, 22, 1) 0%, rgba(39, 32, 17, 1) 44%, rgba(18, 20, 33, 1) 100%)",
    glowA: "rgba(250, 204, 21, 0.2)",
    glowB: "rgba(249, 115, 22, 0.16)",
    sheen: "rgba(255, 255, 255, 0.08)",
  },
  {
    base: "linear-gradient(135deg, rgba(9, 14, 25, 1) 0%, rgba(22, 28, 52, 1) 40%, rgba(21, 19, 31, 1) 100%)",
    glowA: "rgba(96, 165, 250, 0.22)",
    glowB: "rgba(45, 212, 191, 0.18)",
    sheen: "rgba(255, 255, 255, 0.08)",
  },
  {
    base: "linear-gradient(135deg, rgba(10, 15, 24, 1) 0%, rgba(30, 19, 29, 1) 42%, rgba(18, 23, 34, 1) 100%)",
    glowA: "rgba(244, 63, 94, 0.18)",
    glowB: "rgba(56, 189, 248, 0.18)",
    sheen: "rgba(255, 255, 255, 0.08)",
  },
]

function hashBannerSeed(seed: string) {
  let hash = 0

  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0
  }

  return hash
}

function getProfileBannerPalette(seed?: string | null) {
  const normalizedSeed = (seed || "industry").trim().toLowerCase()
  const hash = hashBannerSeed(normalizedSeed)
  const palette = PROFILE_BANNER_PALETTES[hash % PROFILE_BANNER_PALETTES.length]

  return {
    ...palette,
    anchorA: `${14 + (hash % 26)}% ${20 + ((hash >> 3) % 18)}%`,
    anchorB: `${68 + ((hash >> 5) % 18)}% ${14 + ((hash >> 7) % 24)}%`,
    sheenAngle: 108 + (hash % 20),
  }
}

export function ProfileBanner({ url, seed, height = PROFILE_BANNER_HEIGHT, allowBlob = false }: ProfileBannerProps) {
  const safeUrl = sanitizeRenderableMediaUrl(url, allowBlob ? { allowBlob: true } : undefined)
  const palette = getProfileBannerPalette(seed)

  if (safeUrl) {
    return (
      <img
        src={safeUrl}
        alt=""
        style={{
          width: "100%",
          height: `${height}px`,
          objectFit: "cover",
          display: "block",
        }}
      />
    )
  }

  return (
    <div
      style={{
        position: "relative",
        height: `${height}px`,
        overflow: "hidden",
        background: palette.base,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: [
            `radial-gradient(circle at ${palette.anchorA}, ${palette.glowA} 0%, rgba(255, 255, 255, 0) 42%)`,
            `radial-gradient(circle at ${palette.anchorB}, ${palette.glowB} 0%, rgba(255, 255, 255, 0) 44%)`,
            `linear-gradient(${palette.sheenAngle}deg, transparent 0%, ${palette.sheen} 22%, transparent 30%)`,
          ].join(", "),
          opacity: 0.9,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: "auto 0 0 0",
          height: "48px",
          background: "linear-gradient(180deg, transparent 0%, rgba(10, 10, 10, 0.7) 100%)",
        }}
      />
    </div>
  )
}

export function ProfileStatItem({ value, label, onClick, borderLeft = false }: ProfileStatItemProps) {
  const sharedStyle = {
    width: "100%",
    minWidth: 0,
    display: "flex",
    flexDirection: "column" as const,
    gap: "3px",
    padding: "0 12px",
    border: "none",
    borderLeft: borderLeft ? "1px solid var(--ui-border)" : "none",
    background: "transparent",
    boxShadow: "none",
    textAlign: "center" as const,
    alignItems: "center" as const,
  }

  const content = (
    <>
      <strong
        style={{
          fontFamily: "var(--font-sans)",
          color: "var(--ui-text)",
          fontSize: "20px",
          fontWeight: 800,
          lineHeight: 1,
          letterSpacing: "-0.05em",
        }}
      >
        {value}
      </strong>
      <span
        style={{
          fontFamily: "var(--font-sans)",
          color: "var(--ui-text-strong)",
          fontSize: "12px",
          fontWeight: 700,
          lineHeight: 1.2,
          letterSpacing: "-0.02em",
        }}
      >
        {label}
      </span>
    </>
  )

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        style={{
          ...sharedStyle,
          cursor: "pointer",
        }}
      >
        {content}
      </button>
    )
  }

  return <div style={sharedStyle}>{content}</div>
}

export function ProfileMetaChip({ label }: { label: string }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "6px",
        padding: "8px 12px",
        borderRadius: "999px",
        border: "1px solid var(--ui-border)",
        background: "var(--ui-surface)",
        color: "var(--ui-text-strong)",
        fontFamily: "var(--font-sans)",
        fontSize: "12px",
        fontWeight: 700,
        lineHeight: 1.1,
        letterSpacing: "-0.02em",
      }}
    >
      {label}
    </span>
  )
}

export function ProfileActionButton({
  children,
  onClick,
  tone = "ghost",
  iconOnly = false,
  stretch = false,
  title,
}: ProfileActionButtonProps) {
  const sharedStyle = {
    border: tone === "primary" ? "none" : "1px solid var(--ui-border-strongest)",
    color:
      tone === "primary"
        ? "#fff"
        : tone === "danger"
          ? "var(--ui-danger)"
          : "var(--ui-text)",
    cursor: "pointer",
    boxShadow: tone === "primary" ? "0 22px 34px -24px var(--ui-primary-shadow)" : "none",
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      style={{
        ...(iconOnly
          ? {
              width: 40,
              height: 40,
              borderRadius: "50%",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }
          : {
              minHeight: 40,
              padding: tone === "primary" ? "11px 18px" : "9px 14px",
              borderRadius: "999px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: stretch ? "100%" : undefined,
              gap: "8px",
              whiteSpace: "nowrap" as const,
              fontFamily: "var(--font-sans)",
              fontSize: tone === "primary" ? "14px" : "13px",
              fontWeight: tone === "primary" ? 800 : 700,
              letterSpacing: "-0.02em",
            }),
        ...sharedStyle,
        background:
          tone === "primary"
            ? "linear-gradient(135deg, rgba(29, 155, 240, 0.96) 0%, rgba(56, 121, 255, 0.96) 100%)"
            : tone === "danger"
              ? "rgba(224, 36, 94, 0.08)"
              : "var(--ui-panel-strong)",
      }}
    >
      {children}
    </button>
  )
}

function NotificationBadge({ count }: { count: number }) {
  if (count <= 0) return null

  return (
    <span
      style={{
        position: "absolute",
        top: "-5px",
        right: "-5px",
        minWidth: "18px",
        height: "18px",
        padding: "0 5px",
        borderRadius: "999px",
        background: "#ff3b30",
        color: "#fff",
        fontSize: "10px",
        fontWeight: 800,
        lineHeight: 1,
        textAlign: "center",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        boxShadow: "0 4px 12px rgba(255, 59, 48, 0.32)",
        border: "2px solid var(--ui-bg)",
        pointerEvents: "none",
        zIndex: 2,
      }}
    >
      {count > 99 ? "99+" : String(count)}
    </span>
  )
}

export default function ProfileScreen({
  currentUser,
  isRussian,
  language,
  unreadNotificationsCount,
  profileTab,
  profilePosts,
  bookmarkedPosts,
  currentUserId,
  pendingPollVotes,
  postLabels,
  onSetProfileTab,
  onOpenNotifications,
  onOpenFollowing,
  onOpenFollowers,
  onEditProfile,
  onOpenSettings,
  onLogout,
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
  currentUser: User
  isRussian: boolean
  language: "en" | "ru"
  unreadNotificationsCount: number
  profileTab: ProfileTab
  profilePosts: Post[]
  bookmarkedPosts: Post[]
  currentUserId?: string | null
  pendingPollVotes: Record<string, boolean>
  postLabels: PostLabels
  onSetProfileTab: (tab: ProfileTab) => void
  onOpenNotifications: () => void
  onOpenFollowing: () => void
  onOpenFollowers: () => void
  onEditProfile: () => void
  onOpenSettings: () => void
  onLogout: () => void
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
  const posts = profileTab === "posts" ? profilePosts : bookmarkedPosts
  const joinedLabel = new Date(currentUser.created_at).toLocaleDateString(language === "ru" ? "ru-RU" : "en-US", {
    month: "long",
    year: "numeric",
  })
  const metaChips = [
    ...(currentUser.location ? [currentUser.location] : []),
    `${t("joined")} ${joinedLabel}`,
  ]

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
          <div
            data-ru-font="display"
            style={{
              flex: 1,
              fontFamily: "var(--font-sans)",
              fontSize: "17px",
              fontWeight: 800,
              letterSpacing: "-0.5px",
              textAlign: "center",
            }}
          >
            {t("profile")}
          </div>
        </div>
      </div>
      <div>
        <ProfileBanner url={currentUser.banner_url} seed={currentUser.username || currentUser.id} />
        <div style={{ padding: "0 16px 18px" }}>
          <div
            style={{
              position: "relative",
              marginTop: `${PROFILE_HERO_OVERLAP}px`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "space-between",
                gap: "12px",
                marginBottom: "14px",
              }}
            >
              <div
                style={{
                  position: "relative",
                  flexShrink: 0,
                  padding: "6px",
                  borderRadius: "999px",
                  background: "linear-gradient(135deg, var(--ui-primary-tint) 0%, var(--ui-accent-tint) 100%)",
                  boxShadow: "0 16px 34px -24px var(--ui-primary-shadow)",
                }}
              >
                <UserAvatar
                  src={currentUser.avatar_url}
                  initials={currentUser.avatar_initials}
                  color={currentUser.avatar_color}
                  size={PROFILE_AVATAR_SIZE}
                  alt={currentUser.display_name}
                  style={{
                    border: "3px solid var(--ui-bg)",
                    boxShadow: "0 16px 34px -24px var(--ui-shadow)",
                  }}
                />
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  alignItems: "flex-start",
                  gap: "8px",
                  flexWrap: "wrap",
                  flex: "1 1 auto",
                }}
              >
                <div style={{ position: "relative", overflow: "visible" }}>
                  <ProfileActionButton
                    onClick={onOpenNotifications}
                    iconOnly
                    title={t("notifications")}
                  >
                    <BellIcon size={18} />
                  </ProfileActionButton>
                  <NotificationBadge count={unreadNotificationsCount} />
                </div>
                <ProfileActionButton onClick={onOpenSettings}>
                  {t("settings")}
                </ProfileActionButton>
              </div>
            </div>
            <div>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "7px 12px",
                  borderRadius: "999px",
                  border: "1px solid var(--ui-border)",
                  background: "var(--ui-surface)",
                  color: "var(--ui-text-strong)",
                  fontFamily: "var(--font-mono)",
                  fontSize: "12px",
                  fontWeight: 500,
                  marginBottom: "12px",
                }}
              >
                @{currentUser.username}
              </div>
              <div
                data-ru-font="display"
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: "24px",
                  fontWeight: 800,
                  letterSpacing: "-0.05em",
                  lineHeight: 1.05,
                  marginBottom: currentUser.bio ? "10px" : "12px",
                }}
              >
                {currentUser.display_name}
              </div>
              {currentUser.bio && (
                <div
                  style={{
                    fontSize: "14px",
                    lineHeight: 1.6,
                    color: "var(--ui-text-strong)",
                    maxWidth: "36ch",
                    marginBottom: "14px",
                  }}
                >
                  {currentUser.bio}
                </div>
              )}
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
                {metaChips.map((chip) => (
                  <ProfileMetaChip key={chip} label={chip} />
                ))}
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                  gap: "0",
                  padding: "12px 0 14px",
                  borderTop: "1px solid var(--ui-border)",
                  borderBottom: "1px solid var(--ui-border)",
                }}
              >
                <ProfileStatItem
                  value={Number(currentUser.following_count || 0)}
                  label={t("following")}
                  onClick={onOpenFollowing}
                />
                <ProfileStatItem
                  value={Number(currentUser.followers_count || 0)}
                  label={t("followers")}
                  onClick={onOpenFollowers}
                  borderLeft
                />
                <ProfileStatItem value={Number(currentUser.posts_count || 0)} label={t("posts")} borderLeft />
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(0, 1fr) auto",
                  gap: "10px",
                  alignItems: "stretch",
                  marginTop: "16px",
                }}
              >
                <div>
                  <ProfileActionButton onClick={onEditProfile} tone="primary" stretch>
                    {t("editProfile")}
                  </ProfileActionButton>
                </div>
                <ProfileActionButton onClick={onLogout} tone="danger">
                  {t("logout")}
                </ProfileActionButton>
              </div>
            </div>
          </div>
        </div>
        <div style={{ padding: "0 16px 16px" }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: "8px",
              padding: "6px",
              borderRadius: "22px",
              border: "1px solid var(--ui-border)",
              background: "var(--ui-surface)",
            }}
          >
            {([["posts", t("posts")], ["bookmarks", t("saved")]] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => onSetProfileTab(key)}
                style={{
                  minHeight: 44,
                  borderRadius: "16px",
                  border: profileTab === key ? "1px solid var(--ui-border-stronger)" : "1px solid transparent",
                  background: profileTab === key ? "var(--ui-panel)" : "transparent",
                  color: profileTab === key ? "var(--ui-text)" : "var(--ui-muted-strong)",
                  fontFamily: "var(--font-sans)",
                  fontSize: "14px",
                  fontWeight: 700,
                  letterSpacing: "-0.02em",
                  cursor: "pointer",
                  boxShadow: profileTab === key ? "0 14px 24px -22px var(--ui-shadow)" : "none",
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div style={{ paddingBottom: "12px" }}>
          <PostStream
            posts={posts}
            emptyState={
              <div style={{ padding: "20px 16px 68px" }}>
                <div
                  style={{
                    borderRadius: "24px",
                    border: "1px solid var(--ui-border)",
                    background: "linear-gradient(180deg, rgba(255, 255, 255, 0.04) 0%, rgba(255, 255, 255, 0.02) 100%)",
                    boxShadow: "0 28px 60px -44px var(--ui-shadow)",
                    padding: "28px 22px",
                  }}
                >
                  <div
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      padding: "7px 11px",
                      borderRadius: "999px",
                      background: "var(--ui-surface)",
                      color: "var(--ui-text-strong)",
                      fontFamily: "var(--font-mono)",
                      fontSize: "11px",
                      fontWeight: 500,
                      marginBottom: "14px",
                    }}
                  >
                    @{currentUser.username}
                  </div>
                  <div
                    data-ru-font="display"
                    style={{
                      fontFamily: "var(--font-sans)",
                      fontSize: "20px",
                      fontWeight: 800,
                      lineHeight: 1.1,
                      letterSpacing: "-0.04em",
                      color: "var(--ui-text)",
                      marginBottom: "8px",
                    }}
                  >
                    {profileTab === "posts" ? t("noPostsProfile") : t("nothingSaved")}
                  </div>
                  <div style={{ color: "var(--ui-muted)", fontSize: "13px", lineHeight: 1.5, maxWidth: "30ch" }}>
                    {profileTab === "posts"
                      ? (isRussian
                          ? "Здесь со временем появятся мысли, заметки и важные обновления профиля."
                          : "Thoughts, notes, and key updates will start to collect here over time.")
                      : (isRussian
                          ? "Сохраненные посты будут собираться здесь как личная полка референсов."
                          : "Saved posts will collect here as a personal reference shelf once you bookmark them.")}
                  </div>
                </div>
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
      </div>
    </>
  )
}
