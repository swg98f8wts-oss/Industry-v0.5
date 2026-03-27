"use client"

import UserAvatar from "@/components/user-avatar"
import { BellIcon } from "@/components/icons"
import type { PostLabels } from "@/components/post-card"
import PostStream from "@/components/app/post-stream"
import type { ProfileTab } from "@/components/app/types"
import type { Post, User } from "@/lib/types"
import { sanitizeRenderableMediaUrl } from "@/lib/media-url"

type ProfileBannerProps = {
  url?: string | null
}

type ProfileStatItemProps = {
  value: number
  label: string
  onClick?: () => void
}

const PROFILE_AVATAR_SIZE = 84
const PROFILE_AVATAR_LIFT = -36

function ProfileBanner({ url }: ProfileBannerProps) {
  const safeUrl = sanitizeRenderableMediaUrl(url)

  if (safeUrl) {
    return (
      <img
        src={safeUrl}
        alt=""
        style={{
          width: "100%",
          height: "100px",
          objectFit: "cover",
          display: "block",
        }}
      />
    )
  }

  return (
    <div style={{
      height: "100px",
      background: "linear-gradient(135deg, var(--ui-primary-tint) 0%, var(--ui-accent-tint) 100%)",
    }}
    />
  )
}

function ProfileStatItem({ value, label, onClick }: ProfileStatItemProps) {
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        style={{
          display: "inline-flex",
          alignItems: "baseline",
          gap: "5px",
          fontFamily: "var(--font-sans)",
          fontSize: "15px",
          lineHeight: 1.05,
          letterSpacing: "-0.035em",
          color: "var(--ui-muted)",
          whiteSpace: "nowrap",
          border: "none",
          background: "transparent",
          padding: 0,
          cursor: "pointer",
        }}
      >
        <strong
          style={{
            fontFamily: "inherit",
            color: "var(--ui-text)",
            fontSize: "16px",
            fontWeight: 760,
            lineHeight: 1.05,
            letterSpacing: "-0.035em",
          }}
        >
          {value}
        </strong>
        <span
          style={{
            fontFamily: "inherit",
            fontSize: "15px",
            fontWeight: 650,
            letterSpacing: "-0.03em",
          }}
        >
          {label}
        </span>
      </button>
    )
  }

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        gap: "5px",
        fontFamily: "var(--font-sans)",
        fontSize: "15px",
        lineHeight: 1.05,
        letterSpacing: "-0.035em",
        color: "var(--ui-muted)",
        whiteSpace: "nowrap",
      }}
    >
      <strong
        style={{
          fontFamily: "inherit",
          color: "var(--ui-text)",
          fontSize: "16px",
          fontWeight: 760,
          lineHeight: 1.05,
          letterSpacing: "-0.035em",
        }}
      >
        {value}
      </strong>
      <span
        style={{
          fontFamily: "inherit",
          fontSize: "15px",
          fontWeight: 650,
          letterSpacing: "-0.03em",
        }}
      >
        {label}
      </span>
    </span>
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
  onHide: (postId: string) => void
  onReport: (postId: string) => void
  onVotePoll: (postId: string, optionId: string) => void
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  const posts = profileTab === "posts" ? profilePosts : bookmarkedPosts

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
            {t("profile")}
          </div>
        </div>
      </div>
      <div>
        <ProfileBanner url={currentUser.banner_url} />
        <div style={{ padding: "0 20px 16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: `${PROFILE_AVATAR_LIFT}px`, marginBottom: "12px" }}>
            <UserAvatar
              src={currentUser.avatar_url}
              initials={currentUser.avatar_initials}
              color={currentUser.avatar_color}
              size={PROFILE_AVATAR_SIZE}
              alt={currentUser.display_name}
              style={{ border: "3px solid var(--ui-bg)" }}
            />
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "flex-end", overflow: "visible" }}>
              <div style={{ position: "relative", overflow: "visible" }}>
                <button
                  onClick={onOpenNotifications}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    border: "1px solid var(--ui-border-strongest)",
                    background: "transparent",
                    color: "var(--ui-text)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    position: "relative",
                  }}
                  aria-label={t("notifications")}
                  title={t("notifications")}
                >
                  <BellIcon size={18} />
                </button>
                <NotificationBadge count={unreadNotificationsCount} />
              </div>
              <button
                onClick={onEditProfile}
                style={{
                  padding: isRussian ? "7px 12px" : "7px 16px",
                  borderRadius: "100px",
                  border: "1px solid var(--ui-border-strongest)",
                  background: "transparent",
                  color: "var(--ui-text)",
                  fontFamily: "var(--font-sans)",
                  fontSize: "13px",
                  fontWeight: 700,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {t("editProfile")}
              </button>
              <button
                onClick={onOpenSettings}
                style={{
                  padding: isRussian ? "7px 12px" : "7px 16px",
                  borderRadius: "100px",
                  border: "1px solid var(--ui-border-strongest)",
                  background: "transparent",
                  color: "var(--ui-text)",
                  fontFamily: "var(--font-sans)",
                  fontSize: "13px",
                  fontWeight: 700,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {t("settings")}
              </button>
              <button
                onClick={onLogout}
                style={{
                  padding: isRussian ? "7px 12px" : "7px 16px",
                  borderRadius: "100px",
                  border: "1px solid var(--ui-border-strongest)",
                  background: "transparent",
                  color: "var(--ui-danger)",
                  fontFamily: "var(--font-sans)",
                  fontSize: "13px",
                  fontWeight: 700,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {t("logout")}
              </button>
            </div>
          </div>
          <div
            data-ru-font="display"
            style={{ fontFamily: "var(--font-sans)", fontSize: "19px", fontWeight: 800, letterSpacing: "-0.4px" }}
          >
            {currentUser.display_name}
          </div>
          <div style={{ fontSize: "13px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)", margin: "2px 0 8px" }}>
            @{currentUser.username}
          </div>
          {currentUser.bio && <div style={{ fontSize: "14px", lineHeight: 1.55, marginBottom: "10px" }}>{currentUser.bio}</div>}
          <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", fontSize: "12px", color: "var(--ui-muted)", marginBottom: "12px" }}>
            {currentUser.location && <span>{currentUser.location}</span>}
            <span>
              {t("joined")}{" "}
              {new Date(currentUser.created_at).toLocaleDateString(language === "ru" ? "ru-RU" : "en-US", {
                month: "long",
                year: "numeric",
              })}
            </span>
          </div>
          <div style={{ display: "flex", gap: "18px", flexWrap: "wrap", marginTop: "2px" }}>
            <ProfileStatItem
              value={Number(currentUser.following_count || 0)}
              label={t("following")}
              onClick={onOpenFollowing}
            />
            <ProfileStatItem
              value={Number(currentUser.followers_count || 0)}
              label={t("followers")}
              onClick={onOpenFollowers}
            />
            <ProfileStatItem value={Number(currentUser.posts_count || 0)} label={t("posts")} />
          </div>
        </div>
        <div style={{ display: "flex", borderBottom: "1px solid var(--ui-border)" }}>
          {([["posts", t("posts")], ["bookmarks", t("saved")]] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => onSetProfileTab(key)}
              style={{
                flex: 1,
                padding: "14px",
                textAlign: "center",
                fontSize: "14px",
                fontWeight: 700,
                cursor: "pointer",
                border: "none",
                background: "transparent",
                color: profileTab === key ? "var(--ui-text)" : "var(--ui-muted)",
                position: "relative",
              }}
            >
              {label}
              {profileTab === key && (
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
        <div>
          <PostStream
            posts={posts}
            emptyState={
              <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                {profileTab === "posts" ? t("noPostsProfile") : t("nothingSaved")}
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
      </div>
    </>
  )
}
