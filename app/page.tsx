"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import type { ChangeEvent, KeyboardEvent, UIEvent } from "react"
import useSWR, { mutate, useSWRConfig } from "swr"
import useSWRInfinite from "swr/infinite"
import { AnimatePresence, motion } from "motion/react"
import PostCard, { type PostLabels } from "@/components/post-card"
import UserAvatar from "@/components/user-avatar"
import PostActionsMenu from "@/components/post-actions-menu"
import PostPollCard from "@/components/post-poll"
import CommentActionsMenu from "@/components/comment-actions-menu"
import ImageCropModal from "@/components/image-crop-modal"
import TagPill from "@/components/tag-pill"
import {
  NavHomeIcon, NavSearchIcon, NavComposeIcon, NavHeartIcon, NavProfileIcon,
  ImageIcon, XIcon, BackIcon, NavSearchIcon as SearchIcon,
  HeartIcon,
  MoreIcon, BellIcon,
} from "@/components/icons"
import type { Post, User, Comment, SearchTag, AppNotification } from "@/lib/types"
import { getTranslator, type Locale, type Translator } from "@/lib/i18n"
import { trackPostEvent } from "@/lib/events/track"
import { consumeCompletedHashtags, extractHashtags, normalizeTag, toDisplayTag } from "@/lib/tags"
import { signIn } from "next-auth/react"

const FOR_YOU_FEED_KEY = "/api/posts?tab=for-you"
const FOLLOWING_FEED_KEY = "/api/posts?tab=following"

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const data = await res.json().catch(() => null)

  if (!res.ok) {
    const message = data && typeof data.error === "string"
      ? data.error
      : `Request failed with status ${res.status}`
    throw new Error(message)
  }

  return data
}

type PostsResponse = {
  posts: Post[]
  nextCursor?: string | null
}

function dedupePostsById(posts: Post[]) {
  const seen = new Set<string>()

  return posts.filter((post) => {
    if (seen.has(post.id)) {
      return false
    }

    seen.add(post.id)
    return true
  })
}

function buildForYouFeedKey(cursor?: string | null) {
  return cursor ? `${FOR_YOU_FEED_KEY}&cursor=${encodeURIComponent(cursor)}` : FOR_YOU_FEED_KEY
}

const DEFAULT_PRIVACY = {
  privateAccount: false,
  showActivityStatus: true,
  allowMessages: true,
}

function formatCompactCount(value: number) {
  return value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(value)
}

const APP_SHELL_BOTTOM_OFFSET = "calc(96px + env(safe-area-inset-bottom))"

function ProfileBanner({ url }: { url?: string | null }) {
  if (url) {
    return (
      <img
        src={url}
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
    }} />
  )
}

function ProfileStatItem({
  value,
  label,
}: {
  value: number
  label: string
}) {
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

function GoogleMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303C33.654 32.657 29.263 36 24 36c-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.27 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917Z" />
      <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.27 4 24 4 16.318 4 9.656 8.337 6.306 14.691Z" />
      <path fill="#4CAF50" d="M24 44c5.168 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.144 35.091 26.696 36 24 36c-5.242 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44Z" />
      <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.05 12.05 0 0 1-4.084 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917Z" />
    </svg>
  )
}

function notificationBadgeText(count: number) {
  if (count > 99) return "99+"
  return String(count)
}

function NotificationBadge({ count, variant = "nav" }: { count: number; variant?: "nav" | "button" }) {
  if (count <= 0) return null

  const isButton = variant === "button"

  return (
    <span
      style={{
        position: "absolute",
        top: isButton ? "-5px" : "-3px",
        right: isButton ? "-5px" : "-8px",
        minWidth: isButton ? "18px" : "16px",
        height: isButton ? "18px" : "16px",
        padding: isButton ? "0 5px" : "0 4px",
        borderRadius: "999px",
        background: "#ff3b30",
        color: "#fff",
        fontSize: isButton ? "10px" : "9px",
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
      {notificationBadgeText(count)}
    </span>
  )
}

function GoogleAuthButton({
  loading,
  onClick,
  label,
}: {
  loading: boolean
  onClick: () => void
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      style={{
        width: "100%",
        minHeight: "58px",
        padding: "14px 20px",
        borderRadius: "999px",
        border: "2px solid rgba(128, 128, 128, 0.9)",
        background: "#fff",
        color: "#1f1f1f",
        fontSize: "15px",
        fontWeight: 700,
        fontFamily: "var(--font-sans)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "14px",
        cursor: loading ? "default" : "pointer",
        opacity: loading ? 0.72 : 1,
        boxSizing: "border-box",
      }}
      aria-label={label}
    >
      <GoogleMark />
      <span>{loading ? "..." : label}</span>
    </button>
  )
}

// ── Auth Screen ──
function AuthScreen({ onAuth, t }: { onAuth: () => void; t: Translator }) {
  const [mode, setMode] = useState<"login" | "register">("login")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [username, setUsername] = useState("")
  const [displayName, setDisplayName] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [socialLoading, setSocialLoading] = useState<string | null>(null)
  const { data: providersData } = useSWR("/api/auth/providers", fetcher)
  const socialProviders = {
    google: Boolean(providersData?.google),
    apple: Boolean(providersData?.apple),
    vk: Boolean(providersData?.vk),
  }
  const hasSocialProviders = socialProviders.google || socialProviders.apple || socialProviders.vk

  const handleSubmit = async () => {
    setError("")
    setLoading(true)
    try {
      const url = mode === "login" ? "/api/auth/login" : "/api/auth/register"
      const body = mode === "login"
        ? { email, password }
        : { email, password, username, displayName }
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || t("somethingWrong"))
        return
      }
      onAuth()
    } catch {
      setError(t("networkError"))
    } finally {
      setLoading(false)
    }
  }

  const handleSocial = async (provider: "google" | "apple" | "vk") => {
    if (!socialProviders[provider]) {
      setError(t("socialNotConfigured"))
      return
    }
    setError("")
    setSocialLoading(provider)
    try {
      const res = await signIn(provider, { redirect: false, callbackUrl: "/" })
      if (!res || res.error) {
        setError(t("socialNotConfigured"))
        return
      }
      if (res.url && typeof window !== "undefined") {
        window.location.href = res.url
      }
    } catch {
      setError(t("socialNotConfigured"))
    } finally {
      setSocialLoading(null)
    }
  }

  return (
    <div style={{
      minHeight: "100vh", background: "var(--ui-bg)", color: "var(--ui-text)",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontFamily: "var(--font-sans)", padding: "20px",
    }}>
      <div style={{ width: "100%", maxWidth: "380px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", marginBottom: "8px" }}>
          <span style={{
            fontSize: "36px", fontWeight: 900, color: "var(--ui-primary)",
            letterSpacing: "-3px", lineHeight: 1, fontFamily: "var(--font-syne)",
          }}>/</span>
          <span style={{ fontSize: "26px", fontWeight: 800, letterSpacing: "-1px", color: "var(--ui-text)", fontFamily: "var(--font-syne)" }}>
            Industry
          </span>
        </div>
        <p style={{ textAlign: "center", color: "var(--ui-muted)", fontSize: "14px", marginBottom: "20px" }}>
          {mode === "login" ? t("welcomeBack") : t("createAccount")}
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void handleSubmit()
          }}
          style={{ display: "flex", flexDirection: "column", gap: "12px" }}
        >
          {mode === "login" && socialProviders.google && (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "2px" }}>
              <GoogleAuthButton
                loading={socialLoading === "google"}
                onClick={() => handleSocial("google")}
                label={t("signInWithGoogle")}
              />
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "2px" }}>
                <div style={{ height: 1, background: "var(--ui-border)", flex: 1 }} />
                <span style={{ fontSize: "12px", color: "var(--ui-muted)" }}>{t("orDivider")}</span>
                <div style={{ height: 1, background: "var(--ui-border)", flex: 1 }} />
              </div>
            </div>
          )}
          {mode === "register" && hasSocialProviders && (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "2px" }}>
              {socialProviders.google && (
                <button
                  type="button"
                  onClick={() => handleSocial("google")}
                  disabled={!!socialLoading}
                  style={{
                    width: "100%", padding: "12px 14px", borderRadius: "100px",
                    border: "1px solid var(--ui-border-stronger)", background: "var(--ui-panel)",
                    color: "var(--ui-text)", fontSize: "14px", fontWeight: 700,
                    fontFamily: "var(--font-sans)", cursor: "pointer",
                    opacity: socialLoading ? 0.7 : 1,
                  }}
                >
                  {socialLoading === "google" ? "..." : t("continueWithGoogle")}
                </button>
              )}
              {socialProviders.apple && (
                <button
                  type="button"
                  onClick={() => handleSocial("apple")}
                  disabled={!!socialLoading}
                  style={{
                    width: "100%", padding: "12px 14px", borderRadius: "100px",
                    border: "1px solid var(--ui-border-stronger)", background: "var(--ui-panel)",
                    color: "var(--ui-text)", fontSize: "14px", fontWeight: 700,
                    fontFamily: "var(--font-sans)", cursor: "pointer",
                    opacity: socialLoading ? 0.7 : 1,
                  }}
                >
                  {socialLoading === "apple" ? "..." : t("continueWithApple")}
                </button>
              )}
              {socialProviders.vk && (
                <button
                  type="button"
                  onClick={() => handleSocial("vk")}
                  disabled={!!socialLoading}
                  style={{
                    width: "100%", padding: "12px 14px", borderRadius: "100px",
                    border: "1px solid var(--ui-border-stronger)", background: "var(--ui-panel)",
                    color: "var(--ui-text)", fontSize: "14px", fontWeight: 700,
                    fontFamily: "var(--font-sans)", cursor: "pointer",
                    opacity: socialLoading ? 0.7 : 1,
                  }}
                >
                  {socialLoading === "vk" ? "..." : t("continueWithVk")}
                </button>
              )}
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "2px" }}>
                <div style={{ height: 1, background: "var(--ui-border)", flex: 1 }} />
                <span style={{ fontSize: "12px", color: "var(--ui-muted)" }}>{t("orDivider")}</span>
                <div style={{ height: 1, background: "var(--ui-border)", flex: 1 }} />
              </div>
            </div>
          )}
          {mode === "register" && (
            <>
              <input
                type="text"
                autoComplete="name"
                placeholder={t("displayName")}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                style={{
                  width: "100%", padding: "14px 16px", borderRadius: "12px",
                  border: "1px solid var(--ui-border-stronger)", background: "var(--ui-surface-2)",
                  color: "var(--ui-text)", fontSize: "16px", fontFamily: "var(--font-sans)",
                  outline: "none", boxSizing: "border-box",
                }}
              />
              <input
                type="text"
                autoComplete="username"
                placeholder={t("username")}
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
                style={{
                  width: "100%", padding: "14px 16px", borderRadius: "12px",
                  border: "1px solid var(--ui-border-stronger)", background: "var(--ui-surface-2)",
                  color: "var(--ui-text)", fontSize: "16px", fontFamily: "var(--font-sans)",
                  outline: "none", boxSizing: "border-box",
                }}
              />
            </>
          )}
          <input
            type="email"
            autoComplete="email"
            placeholder={t("email")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{
              width: "100%", padding: "14px 16px", borderRadius: "12px",
              border: "1px solid var(--ui-border-stronger)", background: "var(--ui-surface-2)",
              color: "var(--ui-text)", fontSize: "16px", fontFamily: "var(--font-sans)",
              outline: "none", boxSizing: "border-box",
            }}
          />
          <input
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            placeholder={t("password")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
            style={{
              width: "100%", padding: "14px 16px", borderRadius: "12px",
              border: "1px solid var(--ui-border-stronger)", background: "var(--ui-surface-2)",
              color: "var(--ui-text)", fontSize: "16px", fontFamily: "var(--font-sans)",
              outline: "none", boxSizing: "border-box",
            }}
          />
          {error && (
            <p style={{ color: "var(--ui-danger)", fontSize: "13px", textAlign: "center" }}>{error}</p>
          )}
          <button
            type="submit"
            disabled={loading}
            style={{
              width: "100%", padding: "14px", borderRadius: "100px", border: "none",
              background: "var(--ui-primary)", color: "#fff", fontSize: "15px", fontWeight: 700,
              fontFamily: "var(--font-sans)", cursor: "pointer",
              opacity: loading ? 0.6 : 1,
            }}
          >
            {loading ? "..." : mode === "login" ? t("signIn") : t("createAccountButton")}
          </button>
        </form>
        <p style={{ textAlign: "center", marginTop: "20px", fontSize: "14px", color: "var(--ui-muted)" }}>
          {mode === "login" ? t("dontHaveAccount") : t("alreadyHaveAccount")}
          <button
            onClick={() => { setMode(mode === "login" ? "register" : "login"); setError("") }}
            style={{
              background: "none", border: "none", color: "var(--ui-primary)", cursor: "pointer",
              fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
            }}
          >
            {mode === "login" ? t("signUp") : t("signInAlt")}
          </button>
        </p>
      </div>
    </div>
  )
}

// ── Comments Modal ──
function CommentsModal({
  post,
  onClose,
  onCommentCreated,
  onCommentDeleted,
  onOpenTag,
  onShare,
  onReport,
  onDelete,
  onVotePoll,
  isPollVotePending,
  currentUserId,
  t,
  postLabels,
}: {
  post: Post
  onClose: () => void
  onCommentCreated: (postId: string) => void
  onCommentDeleted: (postId: string) => void
  onOpenTag: (tag: string) => void
  onShare: (post: Post) => void
  onReport: (postId: string) => void
  onDelete: (postId: string) => void
  onVotePoll: (postId: string, optionId: string) => void
  isPollVotePending: boolean
  currentUserId?: string | null
  t: Translator
  postLabels: PostLabels
}) {
  const { data } = useSWR(`/api/posts/${post.id}/comments`, fetcher, { refreshInterval: 5000 })
  const [text, setText] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [showActionsMenu, setShowActionsMenu] = useState(false)
  const [activeCommentMenuId, setActiveCommentMenuId] = useState<string | null>(null)
  const comments: Comment[] = data?.comments || []
  const canDelete = Boolean(currentUserId && currentUserId === post.user_id)
  const tags = useMemo(
    () => (post.tags && post.tags.length > 0 ? post.tags : extractHashtags(post.content || "")),
    [post.content, post.tags],
  )

  const handleSubmit = async () => {
    if (!text.trim() || submitting) return
    setSubmitting(true)
    const res = await fetch(`/api/posts/${post.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text }),
    })
    if (!res.ok) {
      setSubmitting(false)
      return
    }
    const data = await res.json()
    setText("")
    setSubmitting(false)
    await mutate(
      `/api/posts/${post.id}/comments`,
      (prev: { comments: Comment[] } | undefined) => ({
        comments: [...(prev?.comments || []), data.comment],
      }),
      false
    )
    onCommentCreated(post.id)
  }

  const handleDeleteComment = async (commentId: string) => {
    const res = await fetch(`/api/comments/${commentId}`, { method: "DELETE" })
    if (!res.ok) {
      return
    }

    await mutate(
      `/api/posts/${post.id}/comments`,
      (prev: { comments: Comment[] } | undefined) => ({
        comments: (prev?.comments || []).filter((comment) => comment.id !== commentId),
      }),
      false,
    )
    setActiveCommentMenuId(null)
    onCommentDeleted(post.id)
  }

  const handleToggleCommentLike = async (commentId: string) => {
    const previous = comments

    await mutate(
      `/api/posts/${post.id}/comments`,
      (prev: { comments: Comment[] } | undefined) => ({
        comments: (prev?.comments || []).map((comment) =>
          comment.id === commentId
            ? {
                ...comment,
                liked: !comment.liked,
                likes_count: Math.max(0, Number(comment.likes_count) + (comment.liked ? -1 : 1)),
              }
            : comment,
        ),
      }),
      false,
    )

    const res = await fetch(`/api/comments/${commentId}/like`, { method: "POST" })
    if (res.ok) return

    await mutate(
      `/api/posts/${post.id}/comments`,
      { comments: previous },
      false,
    )
  }

  const handleReportComment = async (commentId: string) => {
    if (typeof window !== "undefined" && !window.confirm(t("reportCommentConfirm"))) return

    const res = await fetch(`/api/comments/${commentId}/report`, { method: "POST" })
    if (!res.ok) {
      console.error(`Report comment failed with status ${res.status}`)
      return
    }

    setActiveCommentMenuId(null)
    if (typeof window !== "undefined") {
      window.alert(t("commentReportSent"))
    }
  }

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 500,
        background: "var(--ui-overlay)", backdropFilter: "blur(6px)",
        display: "flex", alignItems: "flex-end",
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%", maxWidth: "600px", margin: "0 auto",
          background: "var(--ui-panel)",
          borderRadius: "24px 24px 0 0",
          border: "1px solid var(--ui-border-strong)",
          borderBottom: "none",
          maxHeight: "90vh", display: "flex", flexDirection: "column",
          animation: "slideUp 0.25s cubic-bezier(0.34,1.2,0.64,1)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: "flex", alignItems: "center", gap: "10px",
            padding: "16px 18px",
            borderBottom: "1px solid var(--ui-border)",
          }}
        >
          <button
            onClick={onClose}
            style={{
              width: 32, height: 32, borderRadius: "50%", border: "none",
              background: "var(--ui-surface)", color: "var(--ui-text)",
              fontSize: "18px", cursor: "pointer", display: "flex",
              alignItems: "center", justifyContent: "center",
            }}
          >
            <XIcon size={16} />
          </button>
          <span style={{ flex: 1, textAlign: "center", fontSize: "16px", fontWeight: 800, letterSpacing: "-0.3px" }}>
            {t("post")}
          </span>
          <div style={{ width: 32 }} />
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "0" }}>
          {/* Original post */}
          <div style={{ padding: "16px 18px", borderBottom: "1px solid var(--ui-border)" }}>
            <div style={{ display: "flex", gap: "12px" }}>
              <UserAvatar
                src={post.avatar_url}
                initials={post.avatar_initials}
                color={post.avatar_color}
                size={44}
                alt={post.display_name}
              />
                <div style={{ flex: 1 }}>
                  <div style={{ position: "relative", paddingRight: "38px", marginBottom: "4px" }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                      <div style={{ display: "flex", alignItems: "baseline", gap: "6px", flexWrap: "wrap", minWidth: 0, flex: 1 }}>
                        <span style={{ fontWeight: 700, fontSize: "15px" }}>{post.display_name}</span>
                        <span style={{ color: "var(--ui-muted)", fontSize: "13px", fontFamily: "var(--font-mono)", overflowWrap: "anywhere" }}>
                          @{post.username}
                        </span>
                      </div>
                    </div>
                    <div style={{ position: "absolute", top: "-4px", right: 0 }}>
                      <button
                        onClick={(event) => {
                          event.stopPropagation()
                        setShowActionsMenu((value) => !value)
                      }}
                      style={{
                        width: 30, height: 30,
                        border: "none", borderRadius: "999px",
                        background: showActionsMenu ? "var(--ui-surface)" : "transparent",
                        color: "var(--ui-muted)",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        cursor: "pointer",
                      }}
                      aria-label={postLabels.postActions}
                    >
                      <MoreIcon size={18} />
                    </button>
                    {showActionsMenu && (
                      <PostActionsMenu
                        canDelete={canDelete}
                        onDelete={canDelete ? () => onDelete(post.id) : undefined}
                        onShare={() => onShare(post)}
                        onReport={!canDelete ? () => onReport(post.id) : undefined}
                        onClose={() => setShowActionsMenu(false)}
                        labels={postLabels}
                        position="bottom-right"
                      />
                    )}
                  </div>
                </div>
                <div style={{ fontSize: "15px", lineHeight: 1.6, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                  {post.content}
                </div>
                {!post.poll && tags.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "12px" }}>
                    {tags.map((tag) => (
                      <TagPill
                        key={tag}
                        tag={tag}
                        onClick={() => onOpenTag(tag)}
                      />
                    ))}
                  </div>
                )}
                {post.image_url && (
                  <img
                    src={post.image_url}
                    alt={t("post")}
                    style={{ width: "100%", borderRadius: "14px", marginTop: "10px", maxHeight: "300px", objectFit: "cover" }}
                  />
                )}
                {post.poll && (
                  <PostPollCard
                    poll={post.poll}
                    onVote={(optionId) => onVotePoll(post.id, optionId)}
                    isSubmitting={isPollVotePending}
                    labels={{ vote: t("vote"), votes: t("votes") }}
                  />
                )}
                {post.poll && tags.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "12px" }}>
                    {tags.map((tag) => (
                      <TagPill
                        key={tag}
                        tag={tag}
                        onClick={() => onOpenTag(tag)}
                      />
                    ))}
                  </div>
                )}
                <div style={{ display: "flex", gap: "16px", marginTop: "12px", fontSize: "12px", fontFamily: "var(--font-mono)", color: "var(--ui-muted)" }}>
                  <span>{Number(post.comments_count)} {t("replies")}</span>
                  <span>{Number(post.reposts_count)} {t("reposts")}</span>
                  <span style={{ color: post.liked ? "var(--ui-danger)" : undefined }}>
                    {post.liked ? "♥" : "♡"} {Number(post.likes_count)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Comments */}
          {comments.length === 0 ? (
            <div style={{ padding: "40px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "14px" }}>
              {t("noRepliesYet")}
            </div>
          ) : (
            comments.map((c) => (
              <div key={c.id} style={{ display: "flex", gap: "12px", padding: "14px 18px", borderBottom: "1px solid var(--ui-border-subtle)" }}>
                <UserAvatar
                  src={c.avatar_url}
                  initials={c.avatar_initials}
                  color={c.avatar_color}
                  size={36}
                  alt={c.display_name}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ position: "relative", paddingRight: "36px", marginBottom: "2px", minHeight: "28px" }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                      <div style={{ display: "flex", alignItems: "baseline", gap: "6px", flexWrap: "wrap", minWidth: 0, flex: 1 }}>
                        <span style={{ fontWeight: 700, fontSize: "14px" }}>{c.display_name}</span>
                        <span style={{ color: "var(--ui-muted)", fontSize: "12px", fontFamily: "var(--font-mono)", overflowWrap: "anywhere" }}>
                          @{c.username}
                        </span>
                      </div>
                      <span style={{ color: "var(--ui-muted-2)", fontSize: "11px", fontFamily: "var(--font-mono)", flexShrink: 0 }}>
                        {new Date(c.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                    <div style={{ position: "absolute", top: "-2px", right: 0 }}>
                      <div style={{ position: "relative" }}>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveCommentMenuId((current) => current === c.id ? null : c.id)
                          }}
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: "999px",
                            border: "none",
                            background: activeCommentMenuId === c.id ? "var(--ui-surface)" : "transparent",
                            color: "var(--ui-muted)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                          }}
                          aria-label={postLabels.postActions}
                          title={postLabels.postActions}
                        >
                          <MoreIcon size={16} />
                        </button>
                        {activeCommentMenuId === c.id && (
                          <CommentActionsMenu
                            canDelete={currentUserId === c.user_id}
                            deleteLabel={t("deleteCommentAction")}
                            reportLabel={t("reportCommentAction")}
                            onDelete={() => void handleDeleteComment(c.id)}
                            onReport={() => void handleReportComment(c.id)}
                            onClose={() => setActiveCommentMenuId(null)}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                  <div style={{ fontSize: "14px", lineHeight: 1.5 }}>{c.content}</div>
                  <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                    <button
                      type="button"
                      onClick={() => void handleToggleCommentLike(c.id)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "5px",
                        padding: "4px 10px",
                        borderRadius: "999px",
                        border: "none",
                        background: "transparent",
                        cursor: "pointer",
                        fontFamily: "var(--font-mono)",
                        fontSize: "12px",
                        fontWeight: 500,
                        color: c.liked ? "var(--ui-danger)" : "var(--ui-muted)",
                      }}
                    >
                      <HeartIcon filled={c.liked} size={16} />
                      {formatCompactCount(Number(c.likes_count))}
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Comment input */}
        <div
          style={{
            display: "flex", gap: "10px", padding: "12px 18px",
            borderTop: "1px solid var(--ui-border)",
            paddingBottom: "max(12px, env(safe-area-inset-bottom))",
          }}
        >
          <input
            type="text"
            placeholder={t("replyPlaceholder")}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
            style={{
              flex: 1, background: "var(--ui-surface-2)", border: "1px solid var(--ui-border-strong)",
              borderRadius: "100px", padding: "10px 16px",
              color: "var(--ui-text)", fontSize: "16px", fontFamily: "var(--font-sans)",
              outline: "none",
            }}
          />
          <button
            onClick={handleSubmit}
            disabled={!text.trim() || submitting}
            style={{
              padding: "10px 20px", borderRadius: "100px", border: "none",
              background: "var(--ui-primary)", color: "#fff", fontWeight: 700, fontSize: "14px",
              fontFamily: "var(--font-sans)", cursor: "pointer",
              opacity: text.trim() && !submitting ? 1 : 0.4,
            }}
          >
            {t("reply")}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Quote Compose Modal ──
function QuoteComposeModal({
  quotedPost,
  onSubmit,
  onClose,
  t,
}: {
  quotedPost: Post
  onSubmit: (text: string, quotedPost: Post) => void
  onClose: () => void
  t: Translator
}) {
  const [text, setText] = useState("")
  const MAX = 1000
  const rem = MAX - text.length
  const over = rem < 0

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 500,
        background: "var(--ui-overlay)", backdropFilter: "blur(6px)",
        display: "flex", alignItems: "flex-end",
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%", maxWidth: "600px", margin: "0 auto",
          background: "var(--ui-panel)",
          borderRadius: "24px 24px 0 0",
          border: "1px solid var(--ui-border-strong)",
          borderBottom: "none",
          paddingBottom: "20px",
          animation: "slideUp 0.25s cubic-bezier(0.34,1.2,0.64,1)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: "flex", alignItems: "center", gap: "10px",
            padding: "16px 18px",
            borderBottom: "1px solid var(--ui-border)",
          }}
        >
          <button
            onClick={onClose}
            style={{
              width: 32, height: 32, borderRadius: "50%", border: "none",
              background: "var(--ui-surface)", color: "var(--ui-text)",
              fontSize: "18px", cursor: "pointer", display: "flex",
              alignItems: "center", justifyContent: "center",
            }}
          >
            <XIcon size={16} />
          </button>
          <span style={{ flex: 1, textAlign: "center", fontSize: "16px", fontWeight: 800, letterSpacing: "-0.3px" }}>
            {t("quotePost")}
          </span>
          <button
            disabled={!text.trim() || over}
            onClick={() => { onSubmit(text, quotedPost); onClose() }}
            style={{
              padding: "7px 18px", borderRadius: "100px", border: "none",
              background: text.trim() && !over ? "var(--ui-primary)" : "var(--ui-surface-3)",
              color: text.trim() && !over ? "#fff" : "var(--ui-muted-strong)",
              fontFamily: "var(--font-sans)", fontWeight: 700, fontSize: "14px",
              cursor: text.trim() && !over ? "pointer" : "default",
            }}
          >
            {t("post")}
          </button>
        </div>
        <div style={{ padding: "16px 18px" }}>
          <textarea
            placeholder={t("addComment")}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
            rows={3}
            style={{
              width: "100%", background: "transparent", border: "none", outline: "none",
              fontFamily: "var(--font-sans)", fontSize: "16px",
              color: "var(--ui-text)", resize: "none", lineHeight: 1.6, minHeight: "70px",
              boxSizing: "border-box",
            }}
          />
          <div
            style={{
              border: "1px solid var(--ui-border-stronger)", borderRadius: "14px",
              padding: "12px 14px", marginTop: "10px",
              background: "var(--ui-surface-1)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "5px" }}>
              <UserAvatar
                src={quotedPost.avatar_url}
                initials={quotedPost.avatar_initials}
                color={quotedPost.avatar_color}
                size={18}
                alt={quotedPost.display_name}
              />
              <span style={{ fontSize: "13px", fontWeight: 700 }}>{quotedPost.display_name}</span>
              <span style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
                @{quotedPost.username}
              </span>
            </div>
            <div style={{ fontSize: "13px", lineHeight: 1.5, color: "var(--ui-text-strong)" }}>
              {quotedPost.content.length > 120 ? quotedPost.content.slice(0, 120) + "..." : quotedPost.content}
            </div>
          </div>
        </div>
        <div style={{ padding: "0 18px", display: "flex", justifyContent: "flex-end" }}>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: "12px", color: over ? "var(--ui-error)" : rem <= 20 ? "var(--ui-warning)" : "var(--ui-muted-3)" }}>
            {rem}
          </span>
        </div>
      </div>
    </div>
  )
}

// ── User Profile Modal ──
function UserProfileModal({
  userId,
  currentUserId,
  onClose,
  onLike,
  onRepost,
  onBookmark,
  onQuoteRepost,
  onOpenComments,
  onDeletePost,
  onSharePost,
  onReportPost,
  onVotePoll,
  pendingPollVotes,
  t,
  postLabels,
  dateLocale,
}: {
  userId: string
  currentUserId: string
  onClose: () => void
  onLike: (id: string) => void
  onRepost: (id: string) => void
  onBookmark: (id: string) => void
  onQuoteRepost: (post: Post) => void
  onOpenComments: (post: Post) => void
  onDeletePost: (id: string) => void
  onSharePost: (post: Post) => void
  onReportPost: (postId: string) => void
  onVotePoll: (postId: string, optionId: string) => void
  pendingPollVotes: Record<string, boolean>
  t: Translator
  postLabels: PostLabels
  dateLocale: string
}) {
  const { data: userData, mutate: mutateUser } = useSWR(`/api/users/${userId}`, fetcher)
  const { data: postsData } = useSWR(`/api/posts?userId=${userId}`, fetcher)
  const user: User | null = userData?.user || null
  const posts: Post[] = postsData?.posts || []
  const isOwnProfile = userId === currentUserId

  const handleFollow = () => {
    // Optimistically flip the is_following flag and follower count
    mutateUser(
      (prev: { user: User } | undefined) => {
        if (!prev?.user) return prev
        const u = prev.user
        return {
          ...prev,
          user: {
            ...u,
            is_following: !u.is_following,
            followers_count: Number(u.followers_count) + (u.is_following ? -1 : 1),
          },
        }
      },
      false
    )
    // Fire request in background, then revalidate
    fetch(`/api/users/${userId}/follow`, { method: "POST" }).then(() => mutateUser())
  }

  if (!user) return null

  const joined = new Date(user.created_at).toLocaleDateString(dateLocale, { month: "long", year: "numeric" })

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 400,
        background: "var(--ui-bg)",
        overflowY: "auto",
      }}
    >
      <div style={{ maxWidth: "600px", margin: "0 auto" }}>
        {/* Header */}
        <div
          style={{
            position: "sticky", top: 0, zIndex: 100,
            background: "var(--ui-bg-glass)", backdropFilter: "blur(18px)",
            borderBottom: "1px solid var(--ui-border)",
            padding: "14px 20px",
            display: "flex", alignItems: "center", gap: "12px",
          }}
        >
          <button
            onClick={onClose}
            style={{
              width: 32, height: 32, borderRadius: "50%", border: "none",
              background: "var(--ui-surface)", color: "var(--ui-text)",
              cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <BackIcon size={18} />
          </button>
          <span style={{ flex: 1, textAlign: "center", fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px" }}>
            {t("profile")}
          </span>
          <div style={{ width: 32 }} />
        </div>

        {/* Banner */}
        <ProfileBanner url={user.banner_url} />

        {/* Profile info */}
        <div style={{ padding: "0 20px 16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: "-30px", marginBottom: "12px" }}>
            <UserAvatar
              src={user.avatar_url}
              initials={user.avatar_initials}
              color={user.avatar_color}
              size={72}
              alt={user.display_name}
              style={{ border: "3px solid var(--ui-bg)" }}
            />
            {!isOwnProfile && (
              <button
                onClick={handleFollow}
                style={{
                  padding: "7px 16px", borderRadius: "100px",
                  border: user.is_following ? "1px solid var(--ui-border-strongest)" : "none",
                  background: user.is_following ? "transparent" : "var(--ui-primary)",
                  color: "var(--ui-text)",
                  fontFamily: "var(--font-sans)", fontSize: "13px", fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {user.is_following ? t("following") : t("follow")}
              </button>
            )}
          </div>
          <div
            data-ru-font="display"
            style={{ fontFamily: "var(--font-sans)", fontSize: "19px", fontWeight: 800, letterSpacing: "-0.4px" }}
          >
            {user.display_name}
          </div>
          <div style={{ fontSize: "13px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)", margin: "2px 0 8px" }}>
            @{user.username}
          </div>
          {user.bio && <div style={{ fontSize: "14px", lineHeight: 1.55, marginBottom: "10px" }}>{user.bio}</div>}
          <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", fontSize: "12px", color: "var(--ui-muted)", marginBottom: "12px" }}>
            {user.location && <span>{user.location}</span>}
            <span>{t("joined")} {joined}</span>
          </div>
          <div style={{ display: "flex", gap: "18px", flexWrap: "wrap", marginTop: "2px" }}>
            <ProfileStatItem value={Number(user.following_count)} label={t("following")} />
            <ProfileStatItem value={Number(user.followers_count)} label={t("followers")} />
            <ProfileStatItem value={Number(user.posts_count)} label={t("posts")} />
          </div>
        </div>

        {/* Tabs & Posts */}
        <div style={{ borderBottom: "1px solid var(--ui-border)", display: "flex" }}>
          <div style={{
            flex: 1, padding: "14px", textAlign: "center",
            fontSize: "14px", fontWeight: 700, color: "var(--ui-text)",
            position: "relative",
          }}>
            {t("posts")}
            <div style={{ position: "absolute", bottom: "-1px", left: "50%", transform: "translateX(-50%)", width: "40px", height: "2px", borderRadius: "2px", background: "var(--ui-primary)" }} />
          </div>
        </div>

        <div style={{ paddingBottom: "80px" }}>
          {posts.length === 0 ? (
            <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
              {t("noPostsYet")}
            </div>
          ) : (
            posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                onLike={onLike}
                onRepost={onRepost}
                onBookmark={onBookmark}
                onQuoteRepost={onQuoteRepost}
                onOpenComments={onOpenComments}
                onOpenProfile={(_userId?: string, _username?: string, _sourcePostId?: string) => {}}
                onDelete={onDeletePost}
                onShare={onSharePost}
                onReport={onReportPost}
                onVotePoll={onVotePoll}
                isPollVotePending={Boolean(post.poll && pendingPollVotes[post.id])}
                currentUserId={currentUserId}
                truncateContent
                labels={postLabels}
              />
            ))
          )}
        </div>
      </div>
    </div>
  )
}

// ── Edit Profile Modal ──
function EditProfileModal({
  user,
  onClose,
  onSave,
  t,
}: {
  user: User
  onClose: () => void
  onSave: (user: User) => void
  t: Translator
}) {
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const bannerInputRef = useRef<HTMLInputElement>(null)
  const [username, setUsername] = useState(user.username)
  const [displayName, setDisplayName] = useState(user.display_name)
  const [bio, setBio] = useState(user.bio || "")
  const [location, setLocation] = useState(user.location || "")
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatar_url || null)
  const [bannerUrl, setBannerUrl] = useState<string | null>(user.banner_url || null)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [bannerUploading, setBannerUploading] = useState(false)
  const [pendingCrop, setPendingCrop] = useState<{
    scope: "avatars" | "banners"
    file: File
    objectUrl: string
  } | null>(null)

  useEffect(() => {
    return () => {
      if (pendingCrop?.objectUrl) {
        URL.revokeObjectURL(pendingCrop.objectUrl)
      }
    }
  }, [pendingCrop])

  const uploadImage = useCallback(async (file: File, scope: "avatars" | "banners") => {
    const formData = new FormData()
    formData.append("file", file)
    formData.append("scope", scope)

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

  const handleImageSelect = (
    event: ChangeEvent<HTMLInputElement>,
    scope: "avatars" | "banners",
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return

    setError("")
    setPendingCrop({
      scope,
      file,
      objectUrl: URL.createObjectURL(file),
    })
  }

  const handleCropClose = useCallback(() => {
    setPendingCrop(null)
  }, [])

  const handleCropApply = useCallback(async (file: File) => {
    if (!pendingCrop) return

    setError("")

    try {
      if (pendingCrop.scope === "avatars") {
        setAvatarUploading(true)
        setAvatarUrl(await uploadImage(file, pendingCrop.scope))
      } else {
        setBannerUploading(true)
        setBannerUrl(await uploadImage(file, pendingCrop.scope))
      }
      setPendingCrop(null)
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t("somethingWrong"))
    } finally {
      if (pendingCrop.scope === "avatars") {
        setAvatarUploading(false)
      } else {
        setBannerUploading(false)
      }
    }
  }, [pendingCrop, t, uploadImage])

  const handleSave = async () => {
    if (!displayName.trim() || !username.trim()) {
      setError(t("somethingWrong"))
      return
    }

    setError("")
    setSaving(true)
    const res = await fetch("/api/auth/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username,
        displayName,
        bio,
        location,
        avatarUrl,
        bannerUrl,
      }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => null)
      setError(data?.error || t("somethingWrong"))
      setSaving(false)
      return
    }
    const data = await res.json()
    setSaving(false)
    onSave(data.user)
    onClose()
  }

  return (
    <>
      <div
        style={{
          position: "fixed", inset: 0, zIndex: 500,
          background: "var(--ui-overlay)", backdropFilter: "blur(6px)",
          display: "flex", alignItems: "flex-end",
        }}
        onClick={onClose}
      >
        <div
          style={{
            width: "100%", maxWidth: "600px", margin: "0 auto",
            background: "var(--ui-panel)",
            borderRadius: "24px 24px 0 0",
            border: "1px solid var(--ui-border-strong)",
            borderBottom: "none",
            padding: "20px 18px",
            paddingBottom: "max(20px, env(safe-area-inset-bottom))",
            animation: "slideUp 0.25s cubic-bezier(0.34,1.2,0.64,1)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
        <input
          ref={bannerInputRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          onChange={(event) => handleImageSelect(event, "banners")}
          style={{ display: "none" }}
        />
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          onChange={(event) => handleImageSelect(event, "avatars")}
          style={{ display: "none" }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "20px" }}>
          <button
            onClick={onClose}
            style={{
              width: 32, height: 32, borderRadius: "50%", border: "none",
              background: "var(--ui-surface)", color: "var(--ui-text)",
              fontSize: "18px", cursor: "pointer", display: "flex",
              alignItems: "center", justifyContent: "center",
            }}
          >
            <XIcon size={16} />
          </button>
          <span style={{ flex: 1, textAlign: "center", fontSize: "16px", fontWeight: 800 }}>{t("editProfile")}</span>
          <button
            onClick={handleSave}
            disabled={saving || avatarUploading || bannerUploading || !displayName.trim() || !username.trim()}
            style={{
              padding: "7px 18px", borderRadius: "100px", border: "none",
              background: "var(--ui-primary)", color: "#fff",
              fontFamily: "var(--font-sans)", fontWeight: 700, fontSize: "14px",
              cursor: "pointer", opacity: saving || avatarUploading || bannerUploading || !displayName.trim() || !username.trim() ? 0.6 : 1,
            }}
          >
            {t("save")}
          </button>
        </div>
        <div style={{ marginBottom: "18px" }}>
          <div
            style={{
              position: "relative",
              overflow: "visible",
              borderRadius: "18px",
              border: "1px solid var(--ui-border)",
              background: "var(--ui-surface)",
            }}
          >
            <ProfileBanner url={bannerUrl} />
          </div>
          <div style={{ position: "relative", zIndex: 1, padding: "0 14px", marginTop: "-24px" }}>
            <UserAvatar
              src={avatarUrl}
              initials={user.avatar_initials}
              color={user.avatar_color}
              size={72}
              alt={displayName}
              style={{
                border: "3px solid var(--ui-panel)",
                boxShadow: "0 10px 24px rgba(15, 23, 42, 0.16)",
              }}
            />
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: "10px",
              marginTop: "12px",
            }}
          >
            <button
              type="button"
              onClick={() => {
                if (avatarUrl) {
                  setAvatarUrl(null)
                  return
                }
                avatarInputRef.current?.click()
              }}
              disabled={avatarUploading}
              style={{
                padding: "10px 14px",
                borderRadius: "14px",
                border: "1px solid var(--ui-border-strongest)",
                background: "transparent",
                color: avatarUrl ? "var(--ui-muted)" : "var(--ui-text)",
                fontFamily: "var(--font-sans)",
                fontSize: "12px",
                fontWeight: 700,
                cursor: "pointer",
                opacity: avatarUploading ? 0.6 : 1,
              }}
            >
              {avatarUploading ? "..." : avatarUrl ? t("removeProfilePhoto") : t("uploadPhoto")}
            </button>
            <button
              type="button"
              onClick={() => {
                if (bannerUrl) {
                  setBannerUrl(null)
                  return
                }
                bannerInputRef.current?.click()
              }}
              disabled={bannerUploading}
              style={{
                padding: "10px 14px",
                borderRadius: "14px",
                border: "1px solid var(--ui-border-strongest)",
                background: "transparent",
                color: bannerUrl ? "var(--ui-muted)" : "var(--ui-text)",
                fontFamily: "var(--font-sans)",
                fontSize: "12px",
                fontWeight: 700,
                cursor: "pointer",
                opacity: bannerUploading ? 0.6 : 1,
              }}
            >
              {bannerUploading ? "..." : bannerUrl ? t("removeBanner") : t("uploadBanner")}
            </button>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div>
            <label style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)", marginBottom: "4px", display: "block" }}>{t("displayName")}</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              style={{
                width: "100%", padding: "12px 14px", borderRadius: "12px",
                border: "1px solid var(--ui-border-stronger)", background: "var(--ui-surface-2)",
                color: "var(--ui-text)", fontSize: "16px", fontFamily: "var(--font-sans)",
                outline: "none", boxSizing: "border-box",
              }}
            />
          </div>
          <div>
            <label style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)", marginBottom: "4px", display: "block" }}>{t("username")}</label>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
              style={{
                width: "100%", padding: "12px 14px", borderRadius: "12px",
                border: "1px solid var(--ui-border-stronger)", background: "var(--ui-surface-2)",
                color: "var(--ui-text)", fontSize: "16px", fontFamily: "var(--font-sans)",
                outline: "none", boxSizing: "border-box",
              }}
            />
          </div>
          <div>
            <label style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)", marginBottom: "4px", display: "block" }}>{t("bio")}</label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={3}
              style={{
                width: "100%", padding: "12px 14px", borderRadius: "12px",
                border: "1px solid var(--ui-border-stronger)", background: "var(--ui-surface-2)",
                color: "var(--ui-text)", fontSize: "16px", fontFamily: "var(--font-sans)",
                outline: "none", resize: "none", boxSizing: "border-box",
              }}
            />
          </div>
          <div>
            <label style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)", marginBottom: "4px", display: "block" }}>{t("location")}</label>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              style={{
                width: "100%", padding: "12px 14px", borderRadius: "12px",
                border: "1px solid var(--ui-border-stronger)", background: "var(--ui-surface-2)",
                color: "var(--ui-text)", fontSize: "16px", fontFamily: "var(--font-sans)",
                outline: "none", boxSizing: "border-box",
              }}
            />
          </div>
        </div>
        {error && (
          <div style={{ marginTop: "12px", fontSize: "13px", color: "var(--ui-danger)" }}>
            {error}
          </div>
        )}
        </div>
      </div>
      {pendingCrop && (
        <ImageCropModal
          mode={pendingCrop.scope === "avatars" ? "avatar" : "banner"}
          src={pendingCrop.objectUrl}
          labels={{
            adjustPhoto: t("adjustPhoto"),
            adjustBanner: t("adjustBanner"),
            zoom: t("zoom"),
            loading: t("loading"),
            cancel: t("cancel"),
            usePhoto: t("usePhoto"),
            useBanner: t("useBanner"),
          }}
          onClose={handleCropClose}
          onApply={handleCropApply}
        />
      )}
    </>
  )
}

function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
}: {
  checked: boolean
  onChange: () => void
  ariaLabel: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      aria-label={ariaLabel}
      onClick={() => {
        if (!disabled) {
          onChange()
        }
      }}
      disabled={disabled}
      style={{
        width: 46,
        height: 26,
        borderRadius: "999px",
        border: "1px solid var(--ui-border-strong)",
        background: checked ? "var(--ui-primary)" : "var(--ui-surface)",
        padding: 0,
        position: "relative",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 2,
          left: checked ? 24 : 2,
          width: 20,
          height: 20,
          borderRadius: "50%",
          background: "#fff",
          boxShadow: "0 2px 6px var(--ui-shadow)",
          transition: "left 0.2s ease",
        }}
      />
    </button>
  )
}

// ── Main App ──
export default function TweetService() {
  const { cache } = useSWRConfig()
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [page, setPage] = useState<"home" | "search" | "compose" | "likes" | "profile" | "notifications" | "settings">("home")
  const [settingsTab, setSettingsTab] = useState<"appearance" | "notifications" | "privacy" | "account">("appearance")
  const [activeTab, setActiveTab] = useState("for-you")
  const [quoteTarget, setQuoteTarget] = useState<Post | null>(null)
  const [commentsTarget, setCommentsTarget] = useState<Post | null>(null)
  const [viewingProfile, setViewingProfile] = useState<string | null>(null)
  const [viewingProfileUsername, setViewingProfileUsername] = useState<string | null>(null)
  const [editingProfile, setEditingProfile] = useState(false)
  const [profileTab, setProfileTab] = useState<"posts" | "bookmarks">("posts")
  const [theme, setTheme] = useState<"dark" | "light">("dark")
  const [language, setLanguage] = useState<Locale>("en")
  const [privacy, setPrivacy] = useState(DEFAULT_PRIVACY)
  const [searchFilter, setSearchFilter] = useState<"posts" | "tags" | "accounts">("posts")
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [homeHeaderHidden, setHomeHeaderHidden] = useState(false)
  const [homeHeaderHeight, setHomeHeaderHeight] = useState(0)
  const homeHeaderRef = useRef<HTMLDivElement>(null)
  const feedScrollRef = useRef<HTMLDivElement>(null)
  const lastScrollTopRef = useRef(0)
  const t = getTranslator(language)
  const isRussian = language === "ru"
  const postLabels = {
    youReposted: t("youReposted"),
    undoRepost: t("undoRepost"),
    repost: t("repost"),
    quotePost: t("quotePost"),
    readMore: t("readMore"),
    now: t("now"),
    minutesShort: t("minutesShort"),
    hoursShort: t("hoursShort"),
    daysShort: t("daysShort"),
    postActions: t("postActions"),
    deletePostAction: t("deletePostAction"),
    sharePost: t("sharePost"),
    reportPost: t("reportPost"),
    vote: t("vote"),
    votes: t("votes"),
  }
  const dateLocale = language === "ru" ? "ru-RU" : "en-US"

  // Compose state
  const [draft, setDraft] = useState("")
  const [draftTags, setDraftTags] = useState<string[]>([])
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [showPollBuilder, setShowPollBuilder] = useState(false)
  const [pollOptions, setPollOptions] = useState(["", ""])
  const [mentionQuery, setMentionQuery] = useState("")
  const [mentionRange, setMentionRange] = useState<{ start: number; end: number } | null>(null)
  const [pendingPollVotes, setPendingPollVotes] = useState<Record<string, boolean>>({})
  const [posting, setPosting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const composeTextareaRef = useRef<HTMLTextAreaElement>(null)

  // Search state
  const [searchQuery, setSearchQuery] = useState("")
  const [emailDraft, setEmailDraft] = useState("")
  const [emailCurrentPassword, setEmailCurrentPassword] = useState("")
  const [passwordCurrent, setPasswordCurrent] = useState("")
  const [passwordNext, setPasswordNext] = useState("")
  const [savingEmail, setSavingEmail] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [isClearingNotifications, setIsClearingNotifications] = useState(false)
  const [savingNotificationMode, setSavingNotificationMode] = useState<null | "off" | "all" | "selected">(null)
  const [pendingNotificationAccounts, setPendingNotificationAccounts] = useState<Record<string, boolean>>({})
  const notificationsReadInFlightRef = useRef(false)

  // Auth check
  const { data: meData, mutate: mutateMe } = useSWR("/api/auth/me", fetcher)
  const { data: mentionData } = useSWR(
    authed && page === "compose" && mentionQuery
      ? `/api/users/search?q=${encodeURIComponent(mentionQuery)}`
      : null,
    fetcher
  )
  const { data: notificationSettingsData, mutate: mutateNotificationSettings } = useSWR(
    authed ? "/api/settings/notifications" : null,
    fetcher,
    { dedupingInterval: 10000 }
  )
  const { data: notificationsData, mutate: mutateNotifications } = useSWR(
    authed && page === "notifications" ? "/api/notifications" : null,
    fetcher,
    { refreshInterval: page === "notifications" ? 5000 : 0 }
  )
  const { data: unreadNotificationsData, mutate: mutateUnreadNotifications } = useSWR(
    authed ? "/api/notifications/unread" : null,
    fetcher,
    { refreshInterval: page === "notifications" ? 0 : 5000 }
  )
  const { data: searchAccountsData, mutate: mutateSearchAccounts } = useSWR(
    authed && page === "search" && searchFilter === "accounts" && searchQuery.trim()
      ? `/api/users/search?q=${encodeURIComponent(searchQuery)}&full=1`
      : null,
    fetcher
  )
  const { data: searchTagsData } = useSWR(
    authed && page === "search" && searchFilter === "tags" && searchQuery.trim() && !activeTag
      ? `/api/search/tags?q=${encodeURIComponent(searchQuery)}`
      : null,
    fetcher
  )
  const { data: tagPostsData } = useSWR(
    authed && page === "search" && searchFilter === "tags" && activeTag
      ? `/api/posts?tag=${encodeURIComponent(normalizeTag(activeTag))}`
      : null,
    fetcher
  )

  useEffect(() => {
    if (meData) {
      setAuthed(!!meData.user)
    }
  }, [meData])

  useEffect(() => {
    if (typeof window === "undefined") return
    const savedTheme = localStorage.getItem("theme")
    if (savedTheme === "light" || savedTheme === "dark") setTheme(savedTheme)
    const savedLang = localStorage.getItem("lang")
    if (savedLang === "ru" || savedLang === "en") setLanguage(savedLang)
    const savedPrivacy = localStorage.getItem("privacy")
    if (savedPrivacy) {
      try {
        const parsed = JSON.parse(savedPrivacy) as Partial<typeof DEFAULT_PRIVACY>
        setPrivacy({ ...DEFAULT_PRIVACY, ...parsed })
      } catch {
        setPrivacy(DEFAULT_PRIVACY)
      }
    }
  }, [])

  useEffect(() => {
    if (typeof document === "undefined") return
    document.documentElement.dataset.theme = theme
    localStorage.setItem("theme", theme)
  }, [theme])

  useEffect(() => {
    if (typeof document === "undefined") return
    document.documentElement.lang = language
    localStorage.setItem("lang", language)
  }, [language])

  useEffect(() => {
    if (typeof window === "undefined") return
    localStorage.setItem("privacy", JSON.stringify(privacy))
  }, [privacy])

  useEffect(() => {
    const measure = () => {
      if (homeHeaderRef.current) {
        setHomeHeaderHeight(homeHeaderRef.current.offsetHeight)
      }
    }
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [])

  useEffect(() => {
    lastScrollTopRef.current = feedScrollRef.current?.scrollTop || 0
    setHomeHeaderHidden(false)
  }, [page])

  const currentUser: User | null = meData?.user || null
  const buildPostPath = useCallback((postId: string) => `/post/${encodeURIComponent(postId)}`, [])
  const buildUserPath = useCallback((username: string) => `/u/${encodeURIComponent(username)}`, [])
  const buildTagPath = useCallback((tag: string) => `/tag/${encodeURIComponent(normalizeTag(tag))}`, [])

  const replacePath = useCallback((path: string) => {
    if (typeof window === "undefined") return
    if (window.location.pathname === path) return
    window.history.replaceState({}, "", path)
  }, [])

  const pushPath = useCallback((path: string) => {
    if (typeof window === "undefined") return
    if (window.location.pathname === path) return
    window.history.pushState({}, "", path)
  }, [])

  const clearViewingProfile = useCallback(() => {
    setViewingProfile(null)
    setViewingProfileUsername(null)
  }, [])

  const getBasePath = useCallback((options?: { excludeOverlayProfile?: boolean }) => {
    if (!options?.excludeOverlayProfile && viewingProfileUsername) {
      return buildUserPath(viewingProfileUsername)
    }

    if (page === "profile" && currentUser?.username) {
      return buildUserPath(currentUser.username)
    }

    if (page === "settings") {
      return "/settings"
    }

    if (page === "notifications") {
      return "/notifications"
    }

    if (page === "search" && searchFilter === "tags" && activeTag) {
      return buildTagPath(activeTag)
    }

    return "/"
  }, [activeTag, buildTagPath, buildUserPath, currentUser?.username, page, searchFilter, viewingProfileUsername])

  const openComments = useCallback((
    post: Post,
    historyMode: "push" | "replace" | "none" = "push",
    options?: { trackEvent?: boolean },
  ) => {
    if (options?.trackEvent !== false) {
      trackPostEvent({ postId: post.id, eventType: "open_comments" }, { minIntervalMs: 3_000 })
    }

    setCommentsTarget(post)

    if (historyMode === "push") {
      pushPath(buildPostPath(post.id))
    } else if (historyMode === "replace") {
      replacePath(buildPostPath(post.id))
    }
  }, [buildPostPath, pushPath, replacePath])

  const closeComments = useCallback((historyMode: "replace" | "none" = "replace") => {
    setCommentsTarget(null)

    if (historyMode === "replace") {
      replacePath(getBasePath())
    }
  }, [getBasePath, replacePath])

  const openPostById = useCallback(async (
    postId: string,
    historyMode: "push" | "replace" | "none" = "push",
    options?: { trackEvent?: boolean },
  ) => {
    const data = await fetcher(`/api/posts/${postId}`)
    if (data?.post) {
      openComments(data.post as Post, historyMode, options)
    }
  }, [openComments])

  const openProfileRoute = useCallback(async (
    userId: string,
    username?: string,
    historyMode: "push" | "replace" | "none" = "push",
  ) => {
    let resolvedUsername = username

    if (!resolvedUsername) {
      const data = await fetcher(`/api/users/${userId}`)
      resolvedUsername = data?.user?.username
    }

    if (!resolvedUsername) return

    if (currentUser?.id === userId || currentUser?.username === resolvedUsername) {
      setPage("profile")
      clearViewingProfile()
    } else {
      setViewingProfile(userId)
      setViewingProfileUsername(resolvedUsername)
    }

    if (historyMode === "push") {
      pushPath(buildUserPath(resolvedUsername))
    } else if (historyMode === "replace") {
      replacePath(buildUserPath(resolvedUsername))
    }
  }, [buildUserPath, clearViewingProfile, currentUser?.id, currentUser?.username, pushPath, replacePath])

  const mentionUsers = useMemo<User[]>(() => mentionData?.users || [], [mentionData])
  const notificationMode = notificationSettingsData?.mode || "all"
  const notificationAccounts: User[] = notificationSettingsData?.accounts || []
  const notifications: AppNotification[] = notificationsData?.notifications || []
  const unreadNotificationsCount = Number(unreadNotificationsData?.unread_count ?? notificationsData?.unread_count ?? 0)
  const searchAccounts: User[] = searchAccountsData?.users || []
  const searchTags: SearchTag[] = searchTagsData?.tags || []
  const tagPosts: Post[] = tagPostsData?.posts || []
  const trimmedPollOptions = pollOptions
    .map((option) => option.trim())
    .filter((option) => option.length > 0)
  const hasPollDraft = showPollBuilder && pollOptions.some((option) => option.trim().length > 0)
  const incompletePoll = hasPollDraft && trimmedPollOptions.length < 2

  const syncMentionState = useCallback((value: string, caretPosition?: number | null) => {
    const caret = typeof caretPosition === "number" ? caretPosition : value.length
    const prefix = value.slice(0, caret)
    const atIndex = prefix.lastIndexOf("@")

    if (atIndex === -1) {
      setMentionQuery("")
      setMentionRange(null)
      return
    }

    const before = prefix.slice(0, atIndex)
    const rawQuery = prefix.slice(atIndex + 1)
    const isBoundary = atIndex === 0 || /\s/.test(before.slice(-1))
    const isValid = isBoundary && !/\s/.test(rawQuery)

    if (!isValid) {
      setMentionQuery("")
      setMentionRange(null)
      return
    }

    setMentionQuery(rawQuery.toLowerCase())
    setMentionRange({ start: atIndex, end: caret })
  }, [])

  const handleDraftChange = useCallback((value: string, caretPosition?: number | null) => {
    const consumed = consumeCompletedHashtags(value)
    const nextDraft = consumed.text

    if (consumed.tags.length > 0) {
      setDraftTags((current) => Array.from(new Set([...current, ...consumed.tags])).slice(0, 12))
    }

    setDraft(nextDraft)
    syncMentionState(nextDraft, typeof caretPosition === "number" ? Math.min(caretPosition, nextDraft.length) : caretPosition)

    if (nextDraft !== value) {
      requestAnimationFrame(() => {
        if (!composeTextareaRef.current) return
        const nextCaret = typeof caretPosition === "number" ? Math.min(caretPosition, nextDraft.length) : nextDraft.length
        composeTextareaRef.current.setSelectionRange(nextCaret, nextCaret)
      })
    }
  }, [syncMentionState])

  const handleRemoveDraftTag = useCallback((tag: string) => {
    setDraftTags((current) => current.filter((item) => item !== tag))
  }, [])

  const handleMentionSelect = useCallback((user: User) => {
    if (!mentionRange) return

    const nextDraft = `${draft.slice(0, mentionRange.start)}@${user.username} ${draft.slice(mentionRange.end)}`
    const nextCaret = mentionRange.start + user.username.length + 2
    setDraft(nextDraft)
    setMentionQuery("")
    setMentionRange(null)

    requestAnimationFrame(() => {
      if (!composeTextareaRef.current) return
      composeTextareaRef.current.focus()
      composeTextareaRef.current.setSelectionRange(nextCaret, nextCaret)
    })
  }, [draft, mentionRange])

  const handleComposeKeyDown = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || !mentionUsers.length || !mentionRange) return
    event.preventDefault()
    handleMentionSelect(mentionUsers[0])
  }, [handleMentionSelect, mentionRange, mentionUsers])

  const handleFeedScroll = (e: UIEvent<HTMLDivElement>) => {
    if (page !== "home") return
    const { clientHeight, scrollHeight, scrollTop } = e.currentTarget
    const current = scrollTop
    const last = lastScrollTopRef.current
    const delta = current - last

    if (current < 8) {
      setHomeHeaderHidden(false)
    } else if (delta > 8) {
      setHomeHeaderHidden(true)
    } else if (delta < -8) {
      setHomeHeaderHidden(false)
    }

    if (
      activeTab === "for-you" &&
      hasForYouMore &&
      !isForYouLoadingMore &&
      scrollHeight - (scrollTop + clientHeight) < 480
    ) {
      void setForYouSize(forYouSize + 1)
    }

    lastScrollTopRef.current = current
  }

  useEffect(() => {
    if (currentUser?.email) {
      setEmailDraft(currentUser.email)
    }
  }, [currentUser?.email])

  useEffect(() => {
    if (page !== "settings") {
      setSettingsTab("appearance")
    }
  }, [page])

  useEffect(() => {
    if (searchFilter !== "tags" && activeTag) {
      setActiveTag(null)
    }
  }, [activeTag, searchFilter])

  useEffect(() => {
    if (page !== "notifications" || authed !== true) return

    const hasUnreadNotifications = (notificationsData?.notifications || []).some((notification) => !notification.read_at)
    const unreadCount = Number(unreadNotificationsData?.unread_count ?? notificationsData?.unread_count ?? 0)

    if (!hasUnreadNotifications && unreadCount === 0) return
    if (notificationsReadInFlightRef.current) return

    const readAt = new Date().toISOString()
    notificationsReadInFlightRef.current = true
    mutateUnreadNotifications({ unread_count: 0 }, false)
    mutateNotifications(
      (prev: { notifications: AppNotification[]; unread_count: number } | undefined) =>
        prev ? {
          ...prev,
          unread_count: 0,
          notifications: prev.notifications.map((notification) => ({
            ...notification,
            read_at: notification.read_at || readAt,
          })),
        } : prev,
      false
    )

    fetch("/api/notifications/read", { method: "POST" })
      .then(() => {
        void mutateUnreadNotifications()
        void mutateNotifications()
      })
      .catch((error) => {
        console.error("Failed to mark notifications as read:", error)
      })
      .finally(() => {
        notificationsReadInFlightRef.current = false
      })
  }, [
    authed,
    mutateNotifications,
    mutateUnreadNotifications,
    notificationsData?.notifications,
    notificationsData?.unread_count,
    page,
    unreadNotificationsData?.unread_count,
  ])

  const applyPathState = useCallback(async (pathname: string) => {
    const segments = pathname.split("/").filter(Boolean)

    if (pathname === "/settings") {
      setPage("settings")
      setCommentsTarget(null)
      clearViewingProfile()
      return
    }

    if (pathname === "/notifications") {
      setPage("notifications")
      setCommentsTarget(null)
      clearViewingProfile()
      return
    }

    if (segments[0] === "tag" && segments[1]) {
      const displayTag = toDisplayTag(decodeURIComponent(segments[1]))
      if (displayTag) {
        setPage("search")
        setSearchFilter("tags")
        setSearchQuery(normalizeTag(displayTag))
        setActiveTag(displayTag)
        setCommentsTarget(null)
        clearViewingProfile()
        return
      }
    }

    if (segments[0] === "u" && segments[1]) {
      const username = decodeURIComponent(segments[1])
      setCommentsTarget(null)

      if (currentUser?.username === username) {
        setPage("profile")
        clearViewingProfile()
        return
      }

      const data = await fetcher(`/api/users/by-username/${encodeURIComponent(username)}`)
      if (data?.user?.id) {
        setPage("home")
        setViewingProfile(String(data.user.id))
        setViewingProfileUsername(String(data.user.username))
        return
      }
    }

    if (segments[0] === "post" && segments[1]) {
      clearViewingProfile()
      setPage("home")
      await openPostById(decodeURIComponent(segments[1]), "none", { trackEvent: false })
      return
    }

    setCommentsTarget(null)
    clearViewingProfile()
    setPage("home")
  }, [clearViewingProfile, currentUser?.username, openPostById])

  useEffect(() => {
    if (authed !== true || typeof window === "undefined") return

    let cancelled = false

    const syncFromPath = async () => {
      try {
        await applyPathState(window.location.pathname)
      } catch (error) {
        console.error("Failed to sync route state:", error)
        if (!cancelled) {
          replacePath("/")
          clearViewingProfile()
          setCommentsTarget(null)
          setPage("home")
        }
      }
    }

    void syncFromPath()

    const handlePopState = () => {
      void syncFromPath()
    }

    window.addEventListener("popstate", handlePopState)
    return () => {
      cancelled = true
      window.removeEventListener("popstate", handlePopState)
    }
  }, [applyPathState, authed, clearViewingProfile, replacePath])

  const getForYouFeedPageKey = useCallback((pageIndex: number, previousPageData: PostsResponse | null) => {
    if (!authed) return null
    if (previousPageData && !previousPageData.nextCursor) return null

    return pageIndex === 0
      ? FOR_YOU_FEED_KEY
      : buildForYouFeedKey(previousPageData?.nextCursor ?? null)
  }, [authed])

  const {
    data: forYouData,
    size: forYouSize,
    setSize: setForYouSize,
    mutate: mutateForYouFeed,
    isValidating: isForYouValidating,
  } = useSWRInfinite<PostsResponse>(
    getForYouFeedPageKey,
    fetcher,
    {
      refreshInterval: activeTab === "for-you" ? 10000 : 0,
      revalidateFirstPage: true,
      revalidateAll: false,
    }
  )
  const { data: followingData } = useSWR<PostsResponse>(
    authed && activeTab === "following" ? FOLLOWING_FEED_KEY : null,
    fetcher,
    { refreshInterval: 10000 }
  )

  const forYouFeedPages = useMemo(() => forYouData ?? [], [forYouData])
  const lastForYouPage = forYouFeedPages.at(-1)
  const hasForYouMore = Boolean(lastForYouPage?.nextCursor)
  const isForYouLoadingInitial = authed === true && !forYouData && isForYouValidating
  const isForYouLoadingMore =
    hasForYouMore &&
    isForYouValidating &&
    forYouFeedPages.length > 0 &&
    typeof forYouFeedPages[forYouSize - 1] === "undefined"

  const getPostCacheKeys = useCallback(() => {
    const keys = [
      FOLLOWING_FEED_KEY,
      "/api/posts/liked",
      currentUser ? "/api/posts/bookmarked" : null,
      currentUser ? `/api/posts?userId=${currentUser.id}` : null,
      viewingProfile ? `/api/posts?userId=${viewingProfile}` : null,
      searchQuery.trim() && searchFilter === "posts" ? `/api/posts?search=${encodeURIComponent(searchQuery)}` : null,
      activeTag && searchFilter === "tags" ? `/api/posts?tag=${encodeURIComponent(normalizeTag(activeTag))}` : null,
    ]

    return keys.filter((key): key is string => Boolean(key))
  }, [activeTag, currentUser, searchFilter, searchQuery, viewingProfile])

  const revalidatePostCollections = useCallback(() => {
    void mutateForYouFeed()
    getPostCacheKeys().forEach((key) => {
      void mutate(key)
    })
  }, [getPostCacheKeys, mutateForYouFeed])

  const patchForYouFeedPages = useCallback((
    updater: (posts: Post[]) => Post[],
  ) => {
    mutateForYouFeed(
      (prev: PostsResponse[] | undefined) =>
        prev
          ? prev.map((feedPage) => ({
              ...feedPage,
              posts: updater(feedPage.posts),
            }))
          : prev,
      false,
    )
  }, [mutateForYouFeed])

  const patchPostCollections = useCallback((
    updater: (posts: Post[], key: string) => Post[],
  ) => {
    patchForYouFeedPages((posts) => updater(posts, FOR_YOU_FEED_KEY))
    getPostCacheKeys().forEach((key) => {
      mutate(
        key,
        (prev: PostsResponse | undefined) =>
          prev ? { ...prev, posts: updater(prev.posts, key) } : prev,
        false
      )
    })
  }, [getPostCacheKeys, patchForYouFeedPages])

  const insertPostIntoCollections = useCallback((post: Post) => {
    const prepend = (posts: Post[]) => [post, ...posts.filter((existing) => existing.id !== post.id)]

    mutateForYouFeed(
      (prev: PostsResponse[] | undefined) => {
        if (!prev || prev.length === 0) {
          return [{ posts: [post], nextCursor: null }]
        }

        return prev.map((feedPage, index) =>
          index === 0
            ? { ...feedPage, posts: prepend(feedPage.posts) }
            : feedPage
        )
      },
      false,
    )

    if (currentUser) {
      mutate(
        FOLLOWING_FEED_KEY,
        (prev: PostsResponse | undefined) =>
          prev ? { ...prev, posts: prepend(prev.posts) } : { posts: [post] },
        false
      )
      mutate(
        `/api/posts?userId=${currentUser.id}`,
        (prev: PostsResponse | undefined) =>
          prev ? { ...prev, posts: prepend(prev.posts) } : { posts: [post] },
        false
      )
    }
  }, [currentUser, mutateForYouFeed])

  const { data: likedData } = useSWR(
    authed && page === "likes" ? "/api/posts/liked" : null,
    fetcher
  )
  const { data: bookmarkedData } = useSWR(
    authed && page === "profile" ? "/api/posts/bookmarked" : null,
    fetcher
  )
  const { data: myPostsData } = useSWR(
    authed && page === "profile" && currentUser ? `/api/posts?userId=${currentUser.id}` : null,
    fetcher
  )
  const { data: searchData } = useSWR(
    authed && page === "search" && searchFilter === "posts" && searchQuery.trim()
      ? `/api/posts?search=${encodeURIComponent(searchQuery)}`
      : null,
    fetcher
  )

  const forYouPosts = useMemo(
    () => dedupePostsById(forYouFeedPages.flatMap((feedPage) => feedPage.posts)),
    [forYouFeedPages]
  )
  const followingPosts: Post[] = followingData?.posts || []
  const feedPosts: Post[] = activeTab === "for-you" ? forYouPosts : followingPosts
  const likedPosts: Post[] = likedData?.posts || []
  const bookmarkedPosts: Post[] = bookmarkedData?.posts || []
  const myPosts: Post[] = myPostsData?.posts || []
  const searchPosts: Post[] = searchData?.posts || []
  const isFeedLoading =
    activeTab === "for-you"
      ? isForYouLoadingInitial
      : authed === true && activeTab === "following" && !followingData

  // Optimistic toggle helper: flips boolean field + adjusts count, then fires the real request
  const optimisticToggle = useCallback((
    postId: string,
    field: "liked" | "reposted" | "bookmarked",
    countField: "likes_count" | "reposts_count" | null,
    endpoint: string,
  ) => {
    const previousForYouPages = forYouFeedPages
    const keys = getPostCacheKeys()
    const previousEntries = keys.map((key) => [
      key,
      cache.get(key) as PostsResponse | undefined,
    ] as const)

    patchPostCollections((posts, key) =>
      posts.flatMap((post) => {
        if (post.id !== postId) return [post]

        if (field === "liked" && key === "/api/posts/liked" && post.liked) return []
        if (field === "bookmarked" && key === "/api/posts/bookmarked" && post.bookmarked) return []

        return [{
          ...post,
          [field]: !post[field],
          ...(countField ? {
            [countField]: Math.max(0, Number(post[countField]) + (post[field] ? -1 : 1)),
          } : {}),
        }]
      })
    )

    fetch(endpoint, { method: "POST" })
      .then(async (res) => {
        if (res.ok) return

        mutateForYouFeed(previousForYouPages, false)
        previousEntries.forEach(([key, value]) => {
          mutate(key, value, false)
        })

        let message = `Toggle action failed with status ${res.status}`
        try {
          const data = await res.json()
          if (data && typeof data.error === "string") {
            message = data.error
          }
        } catch {
          // Ignore JSON parse failures and keep the generic message.
        }
        throw new Error(message)
      })
      .catch((error) => {
        console.error("Toggle action failed:", error)
      })
      .finally(() => {
        revalidatePostCollections()
      })
  }, [cache, forYouFeedPages, getPostCacheKeys, mutateForYouFeed, patchPostCollections, revalidatePostCollections])

  const handleLike = useCallback((postId: string) => {
    optimisticToggle(postId, "liked", "likes_count", `/api/posts/${postId}/like`)
  }, [optimisticToggle])

  const handleRepost = useCallback((postId: string) => {
    optimisticToggle(postId, "reposted", "reposts_count", `/api/posts/${postId}/repost`)
  }, [optimisticToggle])

  const handleBookmark = useCallback((postId: string) => {
    optimisticToggle(postId, "bookmarked", null, `/api/posts/${postId}/bookmark`)
  }, [optimisticToggle])

  const handleCommentCreated = useCallback((postId: string) => {
    patchPostCollections((posts) =>
      posts.map((post) =>
        post.id === postId
          ? { ...post, comments_count: Number(post.comments_count) + 1 }
          : post
      )
    )
    setCommentsTarget((current) =>
      current?.id === postId
        ? { ...current, comments_count: Number(current.comments_count) + 1 }
        : current
    )
    revalidatePostCollections()
  }, [patchPostCollections, revalidatePostCollections])

  const handleCommentDeleted = useCallback((postId: string) => {
    patchPostCollections((posts) =>
      posts.map((post) =>
        post.id === postId
          ? { ...post, comments_count: Math.max(0, Number(post.comments_count) - 1) }
          : post
      )
    )
    setCommentsTarget((current) =>
      current?.id === postId
        ? { ...current, comments_count: Math.max(0, Number(current.comments_count) - 1) }
        : current
    )
    revalidatePostCollections()
  }, [patchPostCollections, revalidatePostCollections])

  const buildPostUrl = useCallback((postId: string) => {
    if (typeof window === "undefined") return buildPostPath(postId)
    return `${window.location.origin}${buildPostPath(postId)}`
  }, [buildPostPath])

  const handleSharePost = useCallback(async (post: Post) => {
    const url = buildPostUrl(post.id)

    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title: `${post.display_name} on Industry`,
          text: post.content || post.display_name,
          url,
        })
        return
      }

      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
        if (typeof window !== "undefined") window.alert(t("postLinkCopied"))
        return
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return
      }
      console.error("Share post failed:", error)
    }

    if (typeof window !== "undefined") {
      window.alert(t("postLinkCopyFailed"))
    }
  }, [buildPostUrl, t])

  const handleReportPost = useCallback(async (postId: string) => {
    if (!currentUser) return
    if (typeof window !== "undefined" && !window.confirm(t("reportPostConfirm"))) return

    const res = await fetch(`/api/posts/${postId}/report`, { method: "POST" })
    if (!res.ok) {
      console.error(`Report post failed with status ${res.status}`)
      return
    }

    if (typeof window !== "undefined") {
      window.alert(t("reportSent"))
    }
  }, [currentUser, t])

  const handleDeletePost = useCallback(async (postId: string) => {
    if (!currentUser) return
    if (typeof window !== "undefined" && !window.confirm(t("deletePostConfirm"))) return

    const previousForYouPages = forYouFeedPages
    const keys = getPostCacheKeys()
    const previousEntries = keys.map((key) => [
      key,
      cache.get(key) as PostsResponse | undefined,
    ] as const)
    const previousMe = cache.get("/api/auth/me") as { user: User | null } | undefined
    const deletedCommentsTarget = commentsTarget?.id === postId ? commentsTarget : null
    const deletedQuoteTarget = quoteTarget?.id === postId ? quoteTarget : null

    patchPostCollections((posts) => posts.filter((post) => post.id !== postId))
    mutateMe(
      (prev: { user: User | null } | undefined) => {
        if (!prev?.user) return prev
        return {
          ...prev,
          user: {
            ...prev.user,
            posts_count: Math.max(0, Number(prev.user.posts_count || 0) - 1),
          },
        }
      },
      false,
    )

    if (deletedCommentsTarget) closeComments()
    if (deletedQuoteTarget) setQuoteTarget(null)

    const res = await fetch(`/api/posts/${postId}`, { method: "DELETE" })
    if (!res.ok) {
      mutateForYouFeed(previousForYouPages, false)
      previousEntries.forEach(([key, value]) => {
        mutate(key, value, false)
      })
      mutateMe(previousMe, false)
      if (deletedCommentsTarget) {
        setCommentsTarget(deletedCommentsTarget)
        replacePath(buildPostPath(deletedCommentsTarget.id))
      }
      if (deletedQuoteTarget) setQuoteTarget(deletedQuoteTarget)
      return
    }

    revalidatePostCollections()
    void mutateMe()
  }, [
    cache,
    closeComments,
    commentsTarget,
    currentUser,
    forYouFeedPages,
    getPostCacheKeys,
    mutateMe,
    mutateForYouFeed,
    patchPostCollections,
    quoteTarget,
    revalidatePostCollections,
    buildPostPath,
    replacePath,
    t,
  ])

  const applyOptimisticPollVote = useCallback((poll: Post["poll"], optionId: string) => {
    if (!poll) return poll

    const previousOptionId = poll.user_vote_option_id
    const nextOptionId = previousOptionId === optionId ? null : optionId
    const nextTotalVotes = Math.max(
      0,
      Number(poll.total_votes)
      + (previousOptionId ? 0 : nextOptionId ? 1 : 0)
      - (previousOptionId && !nextOptionId ? 1 : 0),
    )

    const nextOptions = poll.options.map((option) => {
      let votesCount = Number(option.votes_count)

      if (previousOptionId && option.id === previousOptionId && previousOptionId !== nextOptionId) {
        votesCount = Math.max(0, votesCount - 1)
      }

      if (nextOptionId && option.id === nextOptionId && nextOptionId !== previousOptionId) {
        votesCount += 1
      }

      return {
        ...option,
        votes_count: votesCount,
      }
    }).map((option) => ({
      ...option,
      percentage: nextTotalVotes > 0
        ? Math.round((Number(option.votes_count) / nextTotalVotes) * 100)
        : 0,
    }))

    return {
      ...poll,
      total_votes: nextTotalVotes,
      user_vote_option_id: nextOptionId,
      options: nextOptions,
    }
  }, [])

  const handleVotePoll = useCallback(async (postId: string, optionId: string) => {
    if (pendingPollVotes[postId]) return

    const previousForYouPages = forYouFeedPages
    const keys = getPostCacheKeys()
    const previousEntries = keys.map((key) => [
      key,
      cache.get(key) as PostsResponse | undefined,
    ] as const)
    const previousCommentsTarget = commentsTarget

    patchPostCollections((posts) =>
      posts.map((post) =>
        post.id === postId
          ? { ...post, poll: applyOptimisticPollVote(post.poll, optionId) }
          : post
      )
    )

    setCommentsTarget((current) =>
      current?.id === postId
        ? { ...current, poll: applyOptimisticPollVote(current.poll, optionId) }
        : current
    )
    setPendingPollVotes((current) => ({ ...current, [postId]: true }))

    const res = await fetch(`/api/posts/${postId}/poll-vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ optionId }),
    })

    const data = await res.json().catch(() => null)
    if (!res.ok || !data?.poll) {
      mutateForYouFeed(previousForYouPages, false)
      previousEntries.forEach(([key, value]) => {
        mutate(key, value, false)
      })
      setCommentsTarget(previousCommentsTarget)
      setPendingPollVotes((current) => {
        const next = { ...current }
        delete next[postId]
        return next
      })
      console.error("Poll vote failed:", data?.error || res.status)
      return
    }

    patchPostCollections((posts) =>
      posts.map((post) =>
        post.id === postId
          ? { ...post, poll: data.poll }
          : post
      )
    )

    setCommentsTarget((current) =>
      current?.id === postId
        ? { ...current, poll: data.poll }
        : current
    )
    setPendingPollVotes((current) => {
      const next = { ...current }
      delete next[postId]
      return next
    })
  }, [
    applyOptimisticPollVote,
    cache,
    commentsTarget,
    forYouFeedPages,
    getPostCacheKeys,
    mutateForYouFeed,
    patchPostCollections,
    pendingPollVotes,
  ])

  const handlePost = async () => {
    const finalized = consumeCompletedHashtags(draft.endsWith(" ") ? draft : `${draft} `)
    const finalDraft = finalized.text.trim()
    const finalTags = Array.from(new Set([...draftTags, ...finalized.tags])).slice(0, 12)

    if ((!finalDraft && !imageFile && trimmedPollOptions.length < 2) || incompletePoll || posting) return
    setPosting(true)

    let imageUrl = null
    if (imageFile) {
      const formData = new FormData()
      formData.append("file", imageFile)
      formData.append("scope", "posts")
      const uploadRes = await fetch("/api/upload", { method: "POST", body: formData })
      if (!uploadRes.ok) {
        setPosting(false)
        return
      }
      const uploadData = await uploadRes.json()
      imageUrl = uploadData.url
    }

    const res = await fetch("/api/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: finalDraft,
        tags: finalTags,
        imageUrl,
        pollOptions: trimmedPollOptions.length >= 2 ? trimmedPollOptions : undefined,
      }),
    })
    if (!res.ok) {
      setPosting(false)
      return
    }
    const data = await res.json()

    setDraft("")
    setDraftTags([])
    setImageFile(null)
    setImagePreview(null)
    setShowPollBuilder(false)
    setPollOptions(["", ""])
    setMentionQuery("")
    setMentionRange(null)
    setPosting(false)
    navigateToPage("home", "replace")
    insertPostIntoCollections(data.post)
    revalidatePostCollections()
  }

  const handleQuotePost = async (text: string, quotedPost: Post) => {
    const res = await fetch("/api/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text, quotedPostId: quotedPost.id }),
    })
    if (!res.ok) return
    const data = await res.json()
    insertPostIntoCollections(data.post)
    revalidatePostCollections()
    navigateToPage("home", "replace")
  }

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (file) {
      setImageFile(file)
      const reader = new FileReader()
      reader.onload = () => setImagePreview(reader.result as string)
      reader.readAsDataURL(file)
    }
  }

  const handlePollOptionChange = useCallback((index: number, value: string) => {
    setPollOptions((options) => options.map((option, currentIndex) => (
      currentIndex === index ? value : option
    )))
  }, [])

  const handleAddPollOption = useCallback(() => {
    setPollOptions((options) => options.length >= 4 ? options : [...options, ""])
  }, [])

  const handleRemovePollOption = useCallback((index: number) => {
    setPollOptions((options) => {
      if (options.length <= 2) return options
      return options.filter((_, currentIndex) => currentIndex !== index)
    })
  }, [])

  const handleTogglePollBuilder = useCallback(() => {
    setShowPollBuilder((current) => {
      if (current) {
        setPollOptions(["", ""])
        return false
      }

      setPollOptions((options) => options.length >= 2 ? options : ["", ""])
      return true
    })
  }, [])

  const handleLogout = async () => {
    const res = await fetch("/api/auth/logout", { method: "POST" })
    if (!res.ok) return
    await mutate(
      (key) => typeof key === "string" && key.startsWith("/api/"),
      undefined,
      { revalidate: false },
    )
    setPage("home")
    setQuoteTarget(null)
    setCommentsTarget(null)
    clearViewingProfile()
    setEditingProfile(false)
    setSearchQuery("")
    setDraft("")
    setImageFile(null)
    setImagePreview(null)
    setShowPollBuilder(false)
    setPollOptions(["", ""])
    setMentionQuery("")
    setMentionRange(null)
    setAuthed(false)
    mutateMe({ user: null }, false)
    replacePath("/")
  }

  const handleSearchFollow = useCallback(async (userId: string) => {
    if (!currentUser) return

    const previous = searchAccountsData
    mutateSearchAccounts(
      (prev: { users: User[] } | undefined) =>
        prev ? {
          ...prev,
          users: prev.users.map((user) =>
            user.id === userId
              ? { ...user, is_following: !user.is_following }
              : user
          ),
        } : prev,
      false
    )

    const res = await fetch(`/api/users/${userId}/follow`, { method: "POST" })
    if (!res.ok) {
      mutateSearchAccounts(previous, false)
      return
    }

    void mutateSearchAccounts()
  }, [currentUser, mutateSearchAccounts, searchAccountsData])

  const navigateToPage = useCallback((
    nextPage: "home" | "search" | "compose" | "likes" | "profile" | "notifications" | "settings",
    historyMode: "push" | "replace" = "push",
  ) => {
    setPage(nextPage)

    const navigate = historyMode === "replace" ? replacePath : pushPath

    if (nextPage === "profile" && currentUser?.username) {
      clearViewingProfile()
      navigate(buildUserPath(currentUser.username))
      return
    }

    if (nextPage === "settings") {
      clearViewingProfile()
      navigate("/settings")
      return
    }

    if (nextPage === "notifications") {
      clearViewingProfile()
      navigate("/notifications")
      return
    }

    if (nextPage !== "profile") {
      clearViewingProfile()
    }
    navigate("/")
  }, [buildUserPath, clearViewingProfile, currentUser?.username, pushPath, replacePath])

  const handleOpenProfile = useCallback((userId: string, username?: string, sourcePostId?: string) => {
    if (sourcePostId) {
      trackPostEvent({ postId: sourcePostId, eventType: "open_profile" }, { minIntervalMs: 3_000 })
    }
    void openProfileRoute(userId, username, "push")
  }, [openProfileRoute])

  const handleCloseViewingProfile = useCallback(() => {
    clearViewingProfile()
    replacePath(getBasePath({ excludeOverlayProfile: true }))
  }, [clearViewingProfile, getBasePath, replacePath])

  const handleOpenTag = useCallback((tag: string) => {
    const displayTag = toDisplayTag(tag)
    if (!displayTag) return

    setActiveTag(displayTag)
    setSearchFilter("tags")
    setSearchQuery(normalizeTag(displayTag))
    clearViewingProfile()
    setPage("search")
    setCommentsTarget(null)
    pushPath(buildTagPath(displayTag))
  }, [buildTagPath, clearViewingProfile, pushPath])

  const handleNotificationOpen = useCallback(() => {
    navigateToPage("notifications")
  }, [navigateToPage])

  const handleClearNotifications = useCallback(async () => {
    if (isClearingNotifications) return

    const previousNotifications = notificationsData
    const previousUnread = unreadNotificationsData

    setIsClearingNotifications(true)
    void mutateNotifications({ notifications: [], unread_count: 0 }, false)
    void mutateUnreadNotifications({ unread_count: 0 }, false)

    try {
      const res = await fetch("/api/notifications", { method: "DELETE" })
      if (!res.ok) {
        throw new Error("Failed to clear notifications")
      }

      await Promise.all([mutateNotifications(), mutateUnreadNotifications()])
    } catch (error) {
      console.error("Failed to clear notifications:", error)
      void mutateNotifications(previousNotifications, false)
      void mutateUnreadNotifications(previousUnread, false)
    } finally {
      setIsClearingNotifications(false)
    }
  }, [isClearingNotifications, mutateNotifications, mutateUnreadNotifications, notificationsData, unreadNotificationsData])

  const handleNotificationClick = useCallback((notification: AppNotification) => {
    if (notification.post_id) {
      void openPostById(notification.post_id, "push")
      return
    }

    void openProfileRoute(notification.actor.id, notification.actor.username, "push")
  }, [openPostById, openProfileRoute])

  const handleNotificationModeChange = useCallback(async (mode: "off" | "all" | "selected") => {
    if (!notificationSettingsData || savingNotificationMode) return

    setSavingNotificationMode(mode)

    try {
      await mutateNotificationSettings(
        async (prev: { mode: string; accounts: User[] } | undefined) => {
          const optimistic = { mode, accounts: prev?.accounts || [] }
          const res = await fetch("/api/settings/notifications", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode }),
          })
          const data = await res.json().catch(() => null)

          if (!res.ok) {
            throw new Error("Failed to update notification mode")
          }

          return {
            mode: typeof data?.mode === "string" ? data.mode : optimistic.mode,
            accounts: Array.isArray(data?.accounts) ? data.accounts : optimistic.accounts,
          }
        },
        {
          optimisticData: (prev: { mode: string; accounts: User[] } | undefined) => ({
            mode,
            accounts: prev?.accounts || [],
          }),
          rollbackOnError: true,
          revalidate: false,
        }
      )
    } finally {
      setSavingNotificationMode(null)
    }
  }, [mutateNotificationSettings, notificationSettingsData, savingNotificationMode])

  const handleNotificationAccountToggle = useCallback(async (targetUserId: string, enabled: boolean) => {
    if (!notificationSettingsData || pendingNotificationAccounts[targetUserId]) return

    setPendingNotificationAccounts((current) => ({ ...current, [targetUserId]: true }))

    try {
      await mutateNotificationSettings(
        async (prev: { mode: string; accounts: User[] } | undefined) => {
          const accounts = (prev?.accounts || []).map((account) =>
            account.id === targetUserId ? { ...account, enabled } : account
          )

          const res = await fetch("/api/settings/notifications", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ targetUserId, enabled }),
          })
          const data = await res.json().catch(() => null)

          if (!res.ok) {
            throw new Error("Failed to update notification account")
          }

          return {
            mode: typeof data?.mode === "string" ? data.mode : (prev?.mode || notificationMode),
            accounts: Array.isArray(data?.accounts) ? data.accounts : accounts,
          }
        },
        {
          optimisticData: (prev: { mode: string; accounts: User[] } | undefined) => ({
            mode: prev?.mode || notificationMode,
            accounts: (prev?.accounts || []).map((account) =>
              account.id === targetUserId ? { ...account, enabled } : account
            ),
          }),
          rollbackOnError: true,
          revalidate: false,
        }
      )
    } finally {
      setPendingNotificationAccounts((current) => {
        const next = { ...current }
        delete next[targetUserId]
        return next
      })
    }
  }, [mutateNotificationSettings, notificationMode, notificationSettingsData, pendingNotificationAccounts])

  const handleUpdateEmail = useCallback(async () => {
    if (!emailDraft.trim() || !emailCurrentPassword) return
    setSavingEmail(true)

    try {
      const res = await fetch("/api/auth/account/email", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailDraft.trim(),
          currentPassword: emailCurrentPassword,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      mutateMe((prev: { user: User | null } | undefined) => (
        prev?.user
          ? { user: { ...prev.user, email: emailDraft.trim() } }
          : prev
      ), false)
      setEmailCurrentPassword("")
      if (typeof window !== "undefined") window.alert(t("emailUpdated"))
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setSavingEmail(false)
    }
  }, [emailCurrentPassword, emailDraft, mutateMe, t])

  const handleUpdatePassword = useCallback(async () => {
    if (!passwordCurrent || !passwordNext) return
    setSavingPassword(true)

    try {
      const res = await fetch("/api/auth/account/password", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: passwordCurrent,
          newPassword: passwordNext,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      setPasswordCurrent("")
      setPasswordNext("")
      if (typeof window !== "undefined") window.alert(t("passwordUpdated"))
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setSavingPassword(false)
    }
  }, [passwordCurrent, passwordNext, t])

  const handleDeleteAccount = async () => {
    if (typeof window !== "undefined" && !window.confirm(t("deleteAccountConfirm"))) return
    const res = await fetch("/api/auth/account", { method: "DELETE" })
    if (!res.ok) return
    setPage("home")
    setQuoteTarget(null)
    closeComments()
    clearViewingProfile()
    setEditingProfile(false)
    setSearchQuery("")
    setDraft("")
    setImageFile(null)
    setImagePreview(null)
    setShowPollBuilder(false)
    setPollOptions(["", ""])
    setMentionQuery("")
    setMentionRange(null)
    setAuthed(false)
    mutateMe({ user: null }, false)
    replacePath("/")
  }

  if (authed === null) {
    return (
      <div style={{
        minHeight: "100dvh", background: "var(--ui-bg)", color: "var(--ui-text)",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontFamily: "var(--font-sans)",
      }}>
        <div style={{ fontSize: "15px", color: "var(--ui-muted)" }}>{t("loading")}</div>
      </div>
    )
  }

  if (!authed) {
    return <AuthScreen onAuth={() => { setAuthed(true); mutateMe() }} t={t} />
  }

  const MAX = 1000
  const pendingCompose = consumeCompletedHashtags(draft.endsWith(" ") ? draft : `${draft} `)
  const pendingComposeText = pendingCompose.text.trim()
  const remaining = MAX - pendingComposeText.length
  const overLimit = remaining < 0
  const nearLimit = remaining <= 20

  const trending = ([
    { tag: "#shipping", count: `24.1k ${t("postsWord")}` },
    { tag: "#devhumor", count: `18.4k ${t("postsWord")}` },
    { tag: "#productivity", count: `9.2k ${t("postsWord")}` },
    { tag: "#reading", count: `7.8k ${t("postsWord")}` },
    { tag: "#coding", count: `6.3k ${t("postsWord")}` },
  ])

  return (
    <>
      <style>{`
        @keyframes popIn {
          from { opacity: 0; transform: scale(0.94) translateY(-6px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes slideUp {
          from { transform: translateY(60px); opacity: 0; }
          to   { transform: translateY(0); opacity: 1; }
        }
        @keyframes menuIn {
          from { opacity: 0; transform: scale(0.95) translateY(4px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }
      `}</style>

      <div style={{
        minHeight: "100dvh", maxWidth: "600px", margin: "0 auto",
        background: "var(--ui-bg)", color: "var(--ui-text)",
        fontFamily: "var(--font-sans)",
      }}>
        <div
          ref={feedScrollRef}
          onScroll={handleFeedScroll}
          style={{
            height: "100dvh",
            overflowY: "auto",
            paddingBottom: APP_SHELL_BOTTOM_OFFSET,
            scrollPaddingTop: "96px",
            scrollPaddingBottom: APP_SHELL_BOTTOM_OFFSET,
            overscrollBehaviorY: "contain",
            WebkitOverflowScrolling: "touch",
          }}
        >
          {/* ── HOME ── */}
          {page === "home" && (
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
                        fontSize: "22px", fontWeight: 900, color: "var(--ui-primary)",
                        letterSpacing: "-2px", lineHeight: 1, fontFamily: "var(--font-syne)",
                      }}>/</span>
                      <span style={{
                        fontSize: "15px", fontWeight: 800, letterSpacing: "-0.5px",
                        color: "var(--ui-text)", fontFamily: "var(--font-syne)",
                      }}>Industry</span>
                    </div>
                  </div>
                  <div style={{ display: "flex", borderBottom: "1px solid var(--ui-border)" }}>
                    {(["for-you", "following"] as const).map((tab) => (
                      <button
                        key={tab}
                        onClick={() => setActiveTab(tab)}
                        style={{
                          flex: 1, padding: "14px", textAlign: "center",
                          fontSize: "14px", fontWeight: 700, letterSpacing: "0.3px",
                          cursor: "pointer", border: "none", background: "transparent",
                          color: activeTab === tab ? "var(--ui-text)" : "var(--ui-muted)",
                          position: "relative",
                        }}
                      >
                        {tab === "for-you" ? t("forYou") : t("followingTab")}
                        {activeTab === tab && (
                          <div style={{
                            position: "absolute", bottom: "-1px", left: "50%", transform: "translateX(-50%)",
                            width: "40px", height: "2px", borderRadius: "2px", background: "var(--ui-primary)",
                          }} />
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
                ) : feedPosts.length === 0 ? (
                  <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                    {t("noPostsFeed")}
                  </div>
                ) : (
                  <>
                    {feedPosts.map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        onLike={handleLike}
                        onRepost={handleRepost}
                        onBookmark={handleBookmark}
                        onQuoteRepost={setQuoteTarget}
                        onOpenComments={openComments}
                        onOpenProfile={handleOpenProfile}
                        onDelete={handleDeletePost}
                        onShare={handleSharePost}
                        onReport={handleReportPost}
                        onVotePoll={handleVotePoll}
                        isPollVotePending={Boolean(pendingPollVotes[post.id])}
                        currentUserId={currentUser?.id}
                        truncateContent
                        labels={postLabels}
                      />
                    ))}
                    {activeTab === "for-you" && isForYouLoadingMore && (
                      <div style={{ padding: "18px 20px 30px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "14px" }}>
                        {t("loading")}
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}

          {/* ── SEARCH ── */}
          {page === "search" && (
            <>
              <div style={{
                position: "sticky", top: 0, zIndex: 100,
                background: "var(--ui-bg-glass)", backdropFilter: "blur(18px)",
                borderBottom: "1px solid var(--ui-border)",
                padding: "0 20px",
              }}>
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
                  display: "flex", alignItems: "center", gap: "10px",
                  background: "var(--ui-surface)", borderRadius: "100px",
                  padding: "10px 16px", marginBottom: "20px",
                  color: "var(--ui-muted)",
                }}>
                  <SearchIcon />
                  <input
                    placeholder={t("searchPlaceholder")}
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value)
                      if (activeTag) {
                        setActiveTag(null)
                        replacePath("/")
                      }
                    }}
                    autoFocus
                    style={{
                      flex: 1, background: "transparent", border: "none", outline: "none",
                      fontFamily: "var(--font-sans)", fontSize: "16px", color: "var(--ui-text)",
                    }}
                  />
                  {searchQuery && (
                    <button onClick={() => {
                      setSearchQuery("")
                      setActiveTag(null)
                      replacePath("/")
                    }} style={{
                      background: "transparent", border: "none", cursor: "pointer",
                      color: "var(--ui-muted)", fontSize: "20px", lineHeight: 1,
                    }}>
                      {"x"}
                    </button>
                  )}
                </div>
                <div style={{ display: "flex", gap: "8px", marginBottom: "20px", flexWrap: "wrap" }}>
                  {([
                    ["posts", t("searchPosts")],
                    ["tags", t("searchTags")],
                    ["accounts", t("searchAccounts")],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setSearchFilter(key)
                        if (key !== "tags") {
                          setActiveTag(null)
                          replacePath("/")
                        }
                      }}
                      style={{
                        flex: isRussian ? "0 0 auto" : 1,
                        minWidth: isRussian ? "unset" : 0,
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
                {searchQuery.trim().length === 0 ? (
                  <div>
                    <div style={{ fontSize: "18px", fontWeight: 800, letterSpacing: "-0.5px", marginBottom: "12px" }}>{t("trending")}</div>
                    {trending.map((t) => (
                      <div
                        key={t.tag}
                        onClick={() => {
                          handleOpenTag(t.tag)
                        }}
                        style={{
                          display: "flex", justifyContent: "space-between", alignItems: "center",
                          padding: "12px 0", borderBottom: "1px solid var(--ui-border)",
                          cursor: "pointer",
                        }}
                      >
                        <span style={{ fontSize: "15px", fontWeight: 700 }}>{t.tag}</span>
                        <span style={{ fontSize: "12px", fontFamily: "var(--font-mono)", color: "var(--ui-muted)" }}>{t.count}</span>
                      </div>
                    ))}
                  </div>
                ) : searchFilter === "accounts" ? (
                  searchAccounts.length === 0 ? (
                    <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                      {t("noResultsFor", { query: searchQuery })}
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                      {searchAccounts.map((user) => (
                        <div
                          key={user.id}
                          onClick={() => handleOpenProfile(user.id, user.username)}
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
                            </div>
                          </div>
                          {currentUser?.id !== user.id && (
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                void handleSearchFollow(user.id)
                              }}
                              style={{
                                padding: "8px 14px",
                                borderRadius: "999px",
                                border: user.is_following ? "1px solid var(--ui-border-strongest)" : "none",
                                background: user.is_following ? "transparent" : "var(--ui-primary)",
                                color: "var(--ui-text)",
                                fontFamily: "var(--font-sans)",
                                fontSize: "12px",
                                fontWeight: 700,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {user.is_following ? t("following") : t("follow")}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )
                ) : searchFilter === "tags" ? (
                  activeTag ? (
                    <div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "14px", flexWrap: "wrap" }}>
                        <TagPill tag={activeTag} />
                        <button
                          type="button"
                          onClick={() => setActiveTag(null)}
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
                      {tagPosts.length === 0 ? (
                        <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                          {t("noResultsFor", { query: activeTag })}
                        </div>
                      ) : (
                        <div>
                          {tagPosts.map((post) => (
                            <PostCard
                              key={post.id}
                              post={post}
                              onLike={handleLike}
                              onRepost={handleRepost}
                              onBookmark={handleBookmark}
                              onQuoteRepost={setQuoteTarget}
                              onOpenComments={openComments}
                              onOpenProfile={handleOpenProfile}
                              onDelete={handleDeletePost}
                              onShare={handleSharePost}
                              onReport={handleReportPost}
                              onVotePoll={handleVotePoll}
                              isPollVotePending={Boolean(pendingPollVotes[post.id])}
                              currentUserId={currentUser?.id}
                              truncateContent
                              labels={postLabels}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  ) : searchTags.length === 0 ? (
                    <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                      {t("noResultsFor", { query: searchQuery })}
                    </div>
                  ) : (
                    <div>
                      {searchTags.map((tag) => (
                        <button
                          key={tag.tag}
                          type="button"
                          onClick={() => handleOpenTag(tag.tag)}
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
                ) : searchPosts.length === 0 ? (
                  <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                    {t("noResultsFor", { query: searchQuery })}
                  </div>
                ) : (
                  <div>
                    {searchPosts.map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        onLike={handleLike}
                        onRepost={handleRepost}
                        onBookmark={handleBookmark}
                        onQuoteRepost={setQuoteTarget}
                        onOpenComments={openComments}
                        onOpenProfile={handleOpenProfile}
                        onDelete={handleDeletePost}
                        onShare={handleSharePost}
                        onReport={handleReportPost}
                        onVotePoll={handleVotePoll}
                        isPollVotePending={Boolean(pendingPollVotes[post.id])}
                        currentUserId={currentUser?.id}
                        truncateContent
                        labels={postLabels}
                      />
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* ── COMPOSE ── */}
          {page === "compose" && currentUser && (
            <>
              <div style={{
                position: "sticky", top: 0, zIndex: 100,
                background: "var(--ui-bg-glass)", backdropFilter: "blur(18px)",
                borderBottom: "1px solid var(--ui-border)",
                padding: "0 20px",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px", padding: "14px 0" }}>
                  <div
                    data-ru-font="display"
                    style={{ flex: 1, fontFamily: "var(--font-sans)", fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px", textAlign: "center" }}
                  >
                    {t("newPost")}
                  </div>
                </div>
              </div>
              <div style={{ padding: "20px" }}>
                <div style={{
                  display: "flex", gap: "12px",
                  paddingBottom: "16px",
                  borderBottom: "1px solid var(--ui-border)",
                }}>
                  <UserAvatar
                    src={currentUser.avatar_url}
                    initials={currentUser.avatar_initials}
                    color={currentUser.avatar_color}
                    size={44}
                    alt={currentUser.display_name}
                  />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: "8px", marginBottom: "8px" }}>
                      <span style={{ fontSize: "15px", fontWeight: 700 }}>{currentUser.display_name}</span>
                      <span style={{ fontSize: "13px", fontFamily: "var(--font-mono)", color: "var(--ui-muted)" }}>@{currentUser.username}</span>
                    </div>
                    <textarea
                      ref={composeTextareaRef}
                      placeholder={t("whatHappening")}
                      value={draft}
                      onChange={(event) => handleDraftChange(event.target.value, event.target.selectionStart)}
                      onClick={(event) => syncMentionState(event.currentTarget.value, event.currentTarget.selectionStart)}
                      onKeyDown={handleComposeKeyDown}
                      autoFocus
                      rows={6}
                      style={{
                        width: "100%", background: "transparent", border: "none", outline: "none",
                        fontFamily: "var(--font-sans)", fontSize: "16px",
                        color: "var(--ui-text)", resize: "none", lineHeight: 1.6, minHeight: "120px",
                        boxSizing: "border-box",
                      }}
                    />
                    <AnimatePresence initial={false}>
                      {draftTags.length > 0 && (
                        <motion.div
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.18, ease: "easeOut" }}
                          style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "8px" }}
                        >
                          {draftTags.map((tag, index) => (
                            <motion.button
                              key={tag}
                              type="button"
                              layout
                              initial={{ opacity: 0, y: -8, scale: 0.9 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: -6, scale: 0.92 }}
                              transition={{
                                duration: 0.2,
                                delay: index * 0.02,
                                ease: [0.22, 1, 0.36, 1],
                                layout: { duration: 0.18 },
                              }}
                              onClick={() => handleRemoveDraftTag(tag)}
                              style={{
                                border: "none",
                                padding: "1px",
                                borderRadius: "999px",
                                background: "linear-gradient(135deg, rgba(29,155,240,0.95), rgba(82,188,255,0.55), rgba(29,155,240,0.9))",
                                backgroundSize: "180% 180%",
                                animation: "tagGradientShift 6s ease infinite",
                                cursor: "pointer",
                                boxShadow: "0 10px 28px rgba(29, 155, 240, 0.14)",
                              }}
                              title={tag}
                            >
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "8px",
                                  minHeight: "32px",
                                  padding: "0 12px",
                                  borderRadius: "999px",
                                  background: "var(--ui-panel)",
                                  color: "var(--ui-primary)",
                                  fontFamily: "var(--font-sans)",
                                  fontSize: "13px",
                                  fontWeight: 700,
                                  letterSpacing: "-0.2px",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                <span>{tag}</span>
                                <span style={{ fontSize: "14px", color: "var(--ui-muted)" }}>
                                  <XIcon size={12} />
                                </span>
                              </span>
                            </motion.button>
                          ))}
                        </motion.div>
                      )}
                    </AnimatePresence>
                    {imagePreview && (
                      <div style={{ position: "relative", marginTop: "8px" }}>
                        <img src={imagePreview} alt={t("preview")} style={{ width: "100%", borderRadius: "14px", maxHeight: "200px", objectFit: "cover" }} />
                        <button
                          onClick={() => { setImageFile(null); setImagePreview(null) }}
                          style={{
                            position: "absolute", top: 8, right: 8,
                            width: 28, height: 28, borderRadius: "50%",
                            background: "var(--ui-overlay-strong)", border: "none",
                            color: "#fff", cursor: "pointer",
                            display: "flex", alignItems: "center", justifyContent: "center",
                          }}
                        >
                          <XIcon size={14} />
                        </button>
                      </div>
                    )}
                    {mentionRange && mentionUsers.length > 0 && (
                      <div
                        style={{
                          marginTop: "8px",
                          border: "1px solid var(--ui-border)",
                          borderRadius: "16px",
                          background: "var(--ui-panel)",
                          overflow: "hidden",
                        }}
                      >
                        {mentionUsers.map((user) => (
                          <button
                            key={user.id}
                            type="button"
                            onClick={() => handleMentionSelect(user)}
                            style={{
                              width: "100%",
                              display: "flex",
                              alignItems: "center",
                              gap: "10px",
                              padding: "10px 12px",
                              border: "none",
                              background: "transparent",
                              color: "var(--ui-text)",
                              cursor: "pointer",
                              textAlign: "left",
                            }}
                          >
                            <UserAvatar
                              src={user.avatar_url}
                              initials={user.avatar_initials}
                              color={user.avatar_color}
                              size={32}
                              alt={user.display_name}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: "14px", fontWeight: 700 }}>{user.display_name}</div>
                              <div style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
                                @{user.username}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                    {showPollBuilder && (
                      <div style={{
                        marginTop: "12px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "10px",
                        padding: "12px",
                        borderRadius: "16px",
                        border: "1px solid var(--ui-border)",
                        background: "var(--ui-surface-1)",
                      }}>
                        <div style={{ fontSize: "13px", fontWeight: 700 }}>{t("pollOptions")}</div>
                        {pollOptions.map((option, index) => (
                          <div key={index} style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                            <input
                              value={option}
                              onChange={(event) => handlePollOptionChange(index, event.target.value)}
                              placeholder={`${t("optionLabel")} ${index + 1}`}
                              style={{
                                flex: 1, padding: "11px 12px", borderRadius: "12px",
                                border: "1px solid var(--ui-border-stronger)", background: "var(--ui-surface-2)",
                                color: "var(--ui-text)", fontSize: "14px", fontFamily: "var(--font-sans)",
                                outline: "none", boxSizing: "border-box",
                              }}
                            />
                            {pollOptions.length > 2 && (
                              <button
                                type="button"
                                onClick={() => handleRemovePollOption(index)}
                                style={{
                                  width: 36, height: 36, borderRadius: "10px", border: "none",
                                  background: "var(--ui-surface-2)", color: "var(--ui-muted)",
                                  cursor: "pointer", fontSize: "18px",
                                }}
                              >
                                <XIcon size={14} />
                              </button>
                            )}
                          </div>
                        ))}
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={handleAddPollOption}
                            disabled={pollOptions.length >= 4}
                            style={{
                              padding: "8px 12px", borderRadius: "999px",
                              border: "1px solid var(--ui-border-strongest)",
                              background: "transparent", color: "var(--ui-text)",
                              fontFamily: "var(--font-sans)", fontSize: "12px", fontWeight: 700,
                              cursor: pollOptions.length >= 4 ? "default" : "pointer",
                              opacity: pollOptions.length >= 4 ? 0.45 : 1,
                            }}
                          >
                            {t("addOption")}
                          </button>
                          <button
                            type="button"
                            onClick={handleTogglePollBuilder}
                            style={{
                              padding: "8px 12px", borderRadius: "999px",
                              border: "1px solid var(--ui-border-strongest)",
                              background: "transparent", color: "var(--ui-muted)",
                              fontFamily: "var(--font-sans)", fontSize: "12px", fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            {t("removePoll")}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "14px" }}>
                  <div style={{ display: "flex", gap: "4px" }}>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/gif,image/webp"
                      onChange={handleFileSelect}
                      style={{ display: "none" }}
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        width: 36, height: 36, borderRadius: "10px", border: "none",
                        background: "transparent", cursor: "pointer",
                        color: "var(--ui-primary)", display: "flex", alignItems: "center", justifyContent: "center",
                      }}
                    >
                      <ImageIcon />
                    </button>
                    <button
                      type="button"
                      onClick={handleTogglePollBuilder}
                      style={{
                        padding: "0 12px",
                        height: 36,
                        borderRadius: "999px",
                        border: "1px solid var(--ui-border-stronger)",
                        background: showPollBuilder ? "var(--ui-surface-2)" : "transparent",
                        cursor: "pointer",
                        color: "var(--ui-text)",
                        fontFamily: "var(--font-sans)",
                        fontSize: "12px",
                        fontWeight: 700,
                      }}
                    >
                      {showPollBuilder ? t("removePoll") : t("addPoll")}
                    </button>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <span style={{
                      fontFamily: "var(--font-mono)", fontSize: "13px",
                      color: incompletePoll
                        ? "var(--ui-warning)"
                        : nearLimit
                          ? (overLimit ? "var(--ui-error)" : "var(--ui-warning)")
                          : "var(--ui-muted)",
                    }}>
                      {incompletePoll ? `${trimmedPollOptions.length}/2` : remaining}
                    </span>
                    <button
                      onClick={handlePost}
                      disabled={(!pendingComposeText && !imageFile && trimmedPollOptions.length < 2) || overLimit || incompletePoll || posting}
                      style={{
                        padding: "9px 22px", borderRadius: "100px", border: "none", cursor: "pointer",
                        fontFamily: "var(--font-sans)", fontWeight: 700, fontSize: "14px",
                        background: "var(--ui-primary)", color: "#fff",
                        opacity: (pendingComposeText || imageFile || trimmedPollOptions.length >= 2) && !overLimit && !incompletePoll && !posting ? 1 : 0.4,
                      }}
                    >
                      {posting ? "..." : t("post")}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ── LIKES ── */}
          {page === "likes" && (
            <>
              <div style={{
                position: "sticky", top: 0, zIndex: 100,
                background: "var(--ui-bg-glass)", backdropFilter: "blur(18px)",
                borderBottom: "1px solid var(--ui-border)",
                padding: "0 20px",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px", padding: "14px 0" }}>
                  <div
                    data-ru-font="display"
                    style={{ flex: 1, fontFamily: "var(--font-sans)", fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px", textAlign: "center" }}
                  >
                    {t("likes")}
                  </div>
                </div>
              </div>
              <div>
                {likedPosts.length === 0 ? (
                  <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                    {t("noLikesYet")}
                  </div>
                ) : (
                  likedPosts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      onLike={handleLike}
                      onRepost={handleRepost}
                      onBookmark={handleBookmark}
                      onQuoteRepost={setQuoteTarget}
                      onOpenComments={openComments}
                      onOpenProfile={handleOpenProfile}
                      onDelete={handleDeletePost}
                      onShare={handleSharePost}
                      onReport={handleReportPost}
                      onVotePoll={handleVotePoll}
                      isPollVotePending={Boolean(pendingPollVotes[post.id])}
                      currentUserId={currentUser?.id}
                      truncateContent
                      labels={postLabels}
                    />
                  ))
                )}
              </div>
            </>
          )}

          {/* ── NOTIFICATIONS ── */}
          {page === "notifications" && currentUser && (
            <>
              <div style={{
                position: "sticky", top: 0, zIndex: 100,
                background: "var(--ui-bg-glass)", backdropFilter: "blur(18px)",
                borderBottom: "1px solid var(--ui-border)",
                padding: "0 20px",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px", padding: "14px 0" }}>
                  <button
                    onClick={() => navigateToPage("profile", "replace")}
                    style={{
                      width: 32, height: 32, borderRadius: "50%", border: "none",
                      background: "var(--ui-surface)", color: "var(--ui-text)",
                      cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                    }}
                  >
                    <BackIcon size={18} />
                  </button>
                  <div style={{ flex: 1, fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px", textAlign: "center" }}>
                    {t("notifications")}
                  </div>
                  <button
                    type="button"
                    onClick={handleClearNotifications}
                    disabled={notifications.length === 0 || isClearingNotifications}
                    style={{
                      minWidth: "78px",
                      height: "32px",
                      padding: "0 12px",
                      borderRadius: "999px",
                      border: "1px solid var(--ui-border-strongest)",
                      background: "transparent",
                      color: notifications.length === 0 || isClearingNotifications ? "var(--ui-muted-2)" : "var(--ui-text)",
                      cursor: notifications.length === 0 || isClearingNotifications ? "default" : "pointer",
                      fontFamily: "var(--font-sans)",
                      fontSize: "12px",
                      fontWeight: 700,
                      opacity: notifications.length === 0 || isClearingNotifications ? 0.6 : 1,
                    }}
                  >
                    {isClearingNotifications ? t("clearing") : t("clearAll")}
                  </button>
                </div>
              </div>
              <div>
                {notifications.length === 0 ? (
                  <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                    {t("notificationsEmpty")}
                  </div>
                ) : (
                  notifications.map((notification) => {
                    const actionText = notification.type === "follow"
                      ? t("followedYou")
                      : notification.type === "like"
                        ? t("likedYourPost")
                        : notification.type === "comment"
                          ? t("commentedOnYourPost")
                          : t("mentionedYou")
                    const preview = notification.comment_preview || notification.post_preview || ""

                    return (
                      <button
                        key={notification.id}
                        type="button"
                        onClick={() => handleNotificationClick(notification)}
                        style={{
                          width: "100%",
                          display: "flex",
                          alignItems: "flex-start",
                          gap: "12px",
                          padding: "16px 20px",
                          border: "none",
                          borderBottom: "1px solid var(--ui-border)",
                          background: notification.read_at ? "transparent" : "var(--ui-surface-1)",
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        <div style={{ position: "relative", flexShrink: 0 }}>
                          <UserAvatar
                            src={notification.actor.avatar_url}
                            initials={notification.actor.avatar_initials}
                            color={notification.actor.avatar_color}
                            size={42}
                            alt={notification.actor.display_name}
                          />
                          {!notification.read_at && (
                            <span
                              style={{
                                position: "absolute",
                                top: "-2px",
                                right: "-2px",
                                width: "10px",
                                height: "10px",
                                borderRadius: "50%",
                                background: "var(--ui-primary)",
                                boxShadow: "0 0 0 2px var(--ui-bg)",
                              }}
                            />
                          )}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: "14px", lineHeight: 1.5, marginBottom: "4px" }}>
                            <strong>{notification.actor.display_name}</strong>{" "}
                            <span style={{ color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
                              @{notification.actor.username}
                            </span>{" "}
                            <span>{actionText}</span>
                          </div>
                          {preview && (
                            <div style={{ fontSize: "13px", lineHeight: 1.5, color: "var(--ui-muted)", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                              {preview.length > 90 ? `${preview.slice(0, 90).trimEnd()}...` : preview}
                            </div>
                          )}
                          <div style={{ marginTop: "6px", fontSize: "11px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
                            {new Date(notification.created_at).toLocaleString(dateLocale, {
                              day: "numeric",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </div>
                        </div>
                      </button>
                    )
                  })
                )}
              </div>
            </>
          )}

          {/* ── PROFILE ── */}
          {page === "profile" && currentUser && (
            <>
              <div style={{
                position: "sticky", top: 0, zIndex: 100,
                background: "var(--ui-bg-glass)", backdropFilter: "blur(18px)",
                borderBottom: "1px solid var(--ui-border)",
                padding: "0 20px",
              }}>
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
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: "-30px", marginBottom: "12px" }}>
                    <UserAvatar
                      src={currentUser.avatar_url}
                      initials={currentUser.avatar_initials}
                      color={currentUser.avatar_color}
                      size={72}
                      alt={currentUser.display_name}
                      style={{ border: "3px solid var(--ui-bg)" }}
                    />
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "flex-end", overflow: "visible" }}>
                      <div style={{ position: "relative", overflow: "visible" }}>
                        <button
                          onClick={handleNotificationOpen}
                          style={{
                            width: 36, height: 36, borderRadius: "50%",
                            border: "1px solid var(--ui-border-strongest)",
                            background: "transparent", color: "var(--ui-text)",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            cursor: "pointer",
                            position: "relative",
                          }}
                          aria-label={t("notifications")}
                          title={t("notifications")}
                        >
                          <BellIcon size={18} />
                        </button>
                        <NotificationBadge count={unreadNotificationsCount} variant="button" />
                      </div>
                      <button
                        onClick={() => setEditingProfile(true)}
                        style={{
                          padding: isRussian ? "7px 12px" : "7px 16px", borderRadius: "100px",
                          border: "1px solid var(--ui-border-strongest)",
                          background: "transparent", color: "var(--ui-text)",
                          fontFamily: "var(--font-sans)", fontSize: "13px", fontWeight: 700,
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {t("editProfile")}
                      </button>
                      <button
                        onClick={() => navigateToPage("settings")}
                        style={{
                          padding: isRussian ? "7px 12px" : "7px 16px", borderRadius: "100px",
                          border: "1px solid var(--ui-border-strongest)",
                          background: "transparent", color: "var(--ui-text)",
                          fontFamily: "var(--font-sans)", fontSize: "13px", fontWeight: 700,
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {t("settings")}
                      </button>
                      <button
                        onClick={handleLogout}
                        style={{
                          padding: isRussian ? "7px 12px" : "7px 16px", borderRadius: "100px",
                          border: "1px solid var(--ui-border-strongest)",
                          background: "transparent", color: "var(--ui-danger)",
                          fontFamily: "var(--font-sans)", fontSize: "13px", fontWeight: 700,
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
                    <span>{t("joined")} {new Date(currentUser.created_at).toLocaleDateString(language === "ru" ? "ru-RU" : "en-US", { month: "long", year: "numeric" })}</span>
                  </div>
                  <div style={{ display: "flex", gap: "18px", flexWrap: "wrap", marginTop: "2px" }}>
                    <ProfileStatItem value={Number(currentUser.following_count || 0)} label={t("following")} />
                    <ProfileStatItem value={Number(currentUser.followers_count || 0)} label={t("followers")} />
                    <ProfileStatItem value={Number(currentUser.posts_count || 0)} label={t("posts")} />
                  </div>
                </div>
                <div style={{ display: "flex", borderBottom: "1px solid var(--ui-border)" }}>
                  {([["posts", t("posts")], ["bookmarks", t("saved")]] as const).map(([k, l]) => (
                    <button
                      key={k}
                      onClick={() => setProfileTab(k as "posts" | "bookmarks")}
                      style={{
                        flex: 1, padding: "14px", textAlign: "center",
                        fontSize: "14px", fontWeight: 700,
                        cursor: "pointer", border: "none", background: "transparent",
                        color: profileTab === k ? "var(--ui-text)" : "var(--ui-muted)",
                        position: "relative",
                      }}
                    >
                      {l}
                      {profileTab === k && (
                        <div style={{
                          position: "absolute", bottom: "-1px", left: "50%", transform: "translateX(-50%)",
                          width: "40px", height: "2px", borderRadius: "2px", background: "var(--ui-primary)",
                        }} />
                      )}
                    </button>
                  ))}
                </div>
                <div>
                  {(profileTab === "posts" ? myPosts : bookmarkedPosts).length === 0 ? (
                    <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                      {profileTab === "posts" ? t("noPostsProfile") : t("nothingSaved")}
                    </div>
                  ) : (
                    (profileTab === "posts" ? myPosts : bookmarkedPosts).map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        onLike={handleLike}
                        onRepost={handleRepost}
                        onBookmark={handleBookmark}
                        onQuoteRepost={setQuoteTarget}
                        onOpenComments={openComments}
                        onOpenProfile={handleOpenProfile}
                        onDelete={handleDeletePost}
                        onShare={handleSharePost}
                        onReport={handleReportPost}
                        onVotePoll={handleVotePoll}
                        isPollVotePending={Boolean(pendingPollVotes[post.id])}
                        currentUserId={currentUser?.id}
                        truncateContent
                        labels={postLabels}
                      />
                    ))
                  )}
                </div>
              </div>
            </>
          )}

          {/* ── SETTINGS ── */}
          {page === "settings" && currentUser && (
            <>
              <div style={{
                position: "sticky", top: 0, zIndex: 100,
                background: "var(--ui-bg-glass)", backdropFilter: "blur(18px)",
                borderBottom: "1px solid var(--ui-border)",
                padding: "0 20px",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px", padding: "14px 0" }}>
                  <button
                    onClick={() => navigateToPage("profile", "replace")}
                    style={{
                      width: 32, height: 32, borderRadius: "50%", border: "none",
                      background: "var(--ui-surface)", color: "var(--ui-text)",
                      cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                    }}
                  >
                    <BackIcon size={16} />
                  </button>
                  <div style={{ flex: 1, fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px", textAlign: "center" }}>{t("settings")}</div>
                  <div style={{ width: 32 }} />
                </div>
              </div>

              <div style={{ padding: "16px 20px 90px", display: "flex", flexDirection: "column", gap: "16px" }}>
                <div style={{ display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "2px" }}>
                  {([
                    ["appearance", t("appearance")],
                    ["notifications", t("notifications")],
                    ["privacy", t("privacy")],
                    ["account", t("account")],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setSettingsTab(key as typeof settingsTab)}
                      style={{
                        padding: isRussian ? "9px 12px" : "9px 14px",
                        borderRadius: "999px",
                        border: "1px solid var(--ui-border)",
                        background: settingsTab === key ? "var(--ui-panel-strong)" : "transparent",
                        color: settingsTab === key ? "var(--ui-text)" : "var(--ui-muted)",
                        fontFamily: "var(--font-sans)",
                        fontSize: "13px",
                        fontWeight: 700,
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                        flex: "0 0 auto",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {settingsTab === "appearance" && (
                  <>
                    <div style={{
                      border: "1px solid var(--ui-border)",
                      borderRadius: "16px",
                      background: "var(--ui-panel)",
                      padding: "14px",
                    }}>
                      <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                        {t("appearance")}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                        <div style={{ fontSize: "14px", fontWeight: 700 }}>{t("theme")}</div>
                        <div style={{
                          display: "flex", gap: "6px", padding: "4px",
                          borderRadius: "999px", border: "1px solid var(--ui-border)",
                          background: "var(--ui-surface)",
                        }}>
                          <button
                            onClick={() => setTheme("dark")}
                            style={{
                              padding: "6px 12px", borderRadius: "999px",
                              border: "none", cursor: "pointer",
                              background: theme === "dark" ? "var(--ui-panel-strong)" : "transparent",
                              color: theme === "dark" ? "var(--ui-text)" : "var(--ui-muted)",
                              fontFamily: "var(--font-sans)", fontWeight: 700, fontSize: "12px",
                            }}
                          >
                            {t("dark")}
                          </button>
                          <button
                            onClick={() => setTheme("light")}
                            style={{
                              padding: "6px 12px", borderRadius: "999px",
                              border: "none", cursor: "pointer",
                              background: theme === "light" ? "var(--ui-panel-strong)" : "transparent",
                              color: theme === "light" ? "var(--ui-text)" : "var(--ui-muted)",
                              fontFamily: "var(--font-sans)", fontWeight: 700, fontSize: "12px",
                            }}
                          >
                            {t("light")}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div style={{
                      border: "1px solid var(--ui-border)",
                      borderRadius: "16px",
                      background: "var(--ui-panel)",
                      padding: "14px",
                    }}>
                      <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                        {t("language")}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                        <div style={{ fontSize: "14px", fontWeight: 700 }}>{t("appLanguage")}</div>
                        <select
                          value={language}
                          onChange={(e) => setLanguage(e.target.value as Locale)}
                          style={{
                            padding: "8px 12px",
                            borderRadius: "10px",
                            border: "1px solid var(--ui-border-stronger)",
                            background: "var(--ui-surface)",
                            color: "var(--ui-text)",
                            fontFamily: "var(--font-sans)",
                            fontSize: "13px",
                            fontWeight: 600,
                            outline: "none",
                          }}
                        >
                          <option value="en">English</option>
                          <option value="ru">Русский</option>
                        </select>
                      </div>
                    </div>
                  </>
                )}

                {settingsTab === "notifications" && (
                  <>
                    {!notificationSettingsData && (
                      <div style={{ fontSize: "13px", color: "var(--ui-muted)" }}>
                        {t("loading")}
                      </div>
                    )}
                    <div style={{
                      border: "1px solid var(--ui-border)",
                      borderRadius: "16px",
                      background: "var(--ui-panel)",
                      padding: "14px",
                    }}>
                      <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                        {t("notificationsMode")}
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        {([
                          ["off", t("notificationsOff")],
                          ["all", t("notificationsAll")],
                          ["selected", t("notificationsSelected")],
                        ] as const).map(([mode, label]) => (
                          <button
                            key={mode}
                            onClick={() => void handleNotificationModeChange(mode)}
                            disabled={!notificationSettingsData || savingNotificationMode !== null}
                            style={{
                              width: "100%",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "12px",
                              padding: "12px 14px",
                              borderRadius: "14px",
                              border: "1px solid var(--ui-border-stronger)",
                              background: notificationMode === mode ? "var(--ui-surface-2)" : "transparent",
                              color: "var(--ui-text)",
                              cursor: !notificationSettingsData || savingNotificationMode !== null ? "not-allowed" : "pointer",
                              textAlign: "left",
                              opacity: !notificationSettingsData || savingNotificationMode !== null ? 0.6 : 1,
                            }}
                          >
                            <span style={{ fontSize: "14px", fontWeight: 700 }}>{label}</span>
                            <span style={{
                              width: 10,
                              height: 10,
                              borderRadius: "50%",
                              background: notificationMode === mode ? "var(--ui-primary)" : "var(--ui-border-stronger)",
                            }} />
                          </button>
                        ))}
                      </div>
                    </div>

                    {notificationMode === "selected" && (
                      <div style={{
                        border: "1px solid var(--ui-border)",
                        borderRadius: "16px",
                        background: "var(--ui-panel)",
                        padding: "14px",
                      }}>
                        <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                          {t("notifications")}
                        </div>
                        {notificationAccounts.length === 0 ? (
                          <div style={{ fontSize: "13px", color: "var(--ui-muted)" }}>
                            {t("noFollowedAccounts")}
                          </div>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                            {notificationAccounts.map((account) => (
                              <div
                                key={account.id}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: "12px",
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                                  <UserAvatar
                                    src={account.avatar_url}
                                    initials={account.avatar_initials}
                                    color={account.avatar_color}
                                    size={36}
                                    alt={account.display_name}
                                  />
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: "14px", fontWeight: 700 }}>{account.display_name}</div>
                                    <div style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
                                      @{account.username}
                                    </div>
                                  </div>
                                </div>
                                <ToggleSwitch
                                  checked={Boolean(account.enabled)}
                                  onChange={() => void handleNotificationAccountToggle(account.id, !account.enabled)}
                                  ariaLabel={`Toggle notifications for @${account.username}`}
                                  disabled={!notificationSettingsData || Boolean(pendingNotificationAccounts[account.id]) || savingNotificationMode !== null}
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}

                {settingsTab === "privacy" && (
                  <div style={{
                    border: "1px solid var(--ui-border)",
                    borderRadius: "16px",
                    background: "var(--ui-panel)",
                    padding: "14px",
                  }}>
                    <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                      {t("privacy")}
                    </div>
                    <div style={{
                      display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px",
                      padding: "10px 0", borderBottom: "1px solid var(--ui-border)",
                    }}>
                      <div>
                        <div style={{ fontSize: "14px", fontWeight: 700 }}>{t("privateAccount")}</div>
                        <div style={{ fontSize: "12px", color: "var(--ui-muted)" }}>{t("privateAccountDesc")}</div>
                      </div>
                      <ToggleSwitch
                        checked={privacy.privateAccount}
                        onChange={() => setPrivacy((p) => ({ ...p, privateAccount: !p.privateAccount }))}
                        ariaLabel="Toggle private account"
                      />
                    </div>
                    <div style={{
                      display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px",
                      padding: "10px 0", borderBottom: "1px solid var(--ui-border)",
                    }}>
                      <div>
                        <div style={{ fontSize: "14px", fontWeight: 700 }}>{t("activityStatus")}</div>
                        <div style={{ fontSize: "12px", color: "var(--ui-muted)" }}>{t("activityStatusDesc")}</div>
                      </div>
                      <ToggleSwitch
                        checked={privacy.showActivityStatus}
                        onChange={() => setPrivacy((p) => ({ ...p, showActivityStatus: !p.showActivityStatus }))}
                        ariaLabel="Toggle activity status"
                      />
                    </div>
                    <div style={{
                      display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px",
                      padding: "10px 0",
                    }}>
                      <div>
                        <div style={{ fontSize: "14px", fontWeight: 700 }}>{t("directMessages")}</div>
                        <div style={{ fontSize: "12px", color: "var(--ui-muted)" }}>{t("directMessagesDesc")}</div>
                      </div>
                      <ToggleSwitch
                        checked={privacy.allowMessages}
                        onChange={() => setPrivacy((p) => ({ ...p, allowMessages: !p.allowMessages }))}
                        ariaLabel="Toggle direct messages"
                      />
                    </div>
                  </div>
                )}

                {settingsTab === "account" && (
                  <>
                    <div style={{
                      border: "1px solid var(--ui-border)",
                      borderRadius: "16px",
                      background: "var(--ui-panel)",
                      padding: "14px",
                    }}>
                      <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                        {t("changeEmail")}
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        <input
                          type="email"
                          value={emailDraft}
                          onChange={(event) => setEmailDraft(event.target.value)}
                          placeholder={t("email")}
                          style={{
                            width: "100%", padding: "12px 14px", borderRadius: "12px",
                            border: "1px solid var(--ui-border-stronger)", background: "var(--ui-surface-2)",
                            color: "var(--ui-text)", fontSize: "15px", fontFamily: "var(--font-sans)",
                            outline: "none", boxSizing: "border-box",
                          }}
                        />
                        <input
                          type="password"
                          value={emailCurrentPassword}
                          onChange={(event) => setEmailCurrentPassword(event.target.value)}
                          placeholder={t("currentPassword")}
                          style={{
                            width: "100%", padding: "12px 14px", borderRadius: "12px",
                            border: "1px solid var(--ui-border-stronger)", background: "var(--ui-surface-2)",
                            color: "var(--ui-text)", fontSize: "15px", fontFamily: "var(--font-sans)",
                            outline: "none", boxSizing: "border-box",
                          }}
                        />
                        <button
                          onClick={() => void handleUpdateEmail()}
                          disabled={!emailDraft.trim() || !emailCurrentPassword || savingEmail}
                          style={{
                            alignSelf: "flex-start",
                            padding: "9px 16px", borderRadius: "999px",
                            border: "none", background: "var(--ui-primary)", color: "#fff",
                            fontFamily: "var(--font-sans)", fontSize: "13px", fontWeight: 700,
                            cursor: "pointer", opacity: emailDraft.trim() && emailCurrentPassword && !savingEmail ? 1 : 0.45,
                          }}
                        >
                          {savingEmail ? "..." : t("updateEmail")}
                        </button>
                      </div>
                    </div>

                    <div style={{
                      border: "1px solid var(--ui-border)",
                      borderRadius: "16px",
                      background: "var(--ui-panel)",
                      padding: "14px",
                    }}>
                      <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                        {t("changePassword")}
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        <input
                          type="password"
                          value={passwordCurrent}
                          onChange={(event) => setPasswordCurrent(event.target.value)}
                          placeholder={t("currentPassword")}
                          style={{
                            width: "100%", padding: "12px 14px", borderRadius: "12px",
                            border: "1px solid var(--ui-border-stronger)", background: "var(--ui-surface-2)",
                            color: "var(--ui-text)", fontSize: "15px", fontFamily: "var(--font-sans)",
                            outline: "none", boxSizing: "border-box",
                          }}
                        />
                        <input
                          type="password"
                          value={passwordNext}
                          onChange={(event) => setPasswordNext(event.target.value)}
                          placeholder={t("newPassword")}
                          style={{
                            width: "100%", padding: "12px 14px", borderRadius: "12px",
                            border: "1px solid var(--ui-border-stronger)", background: "var(--ui-surface-2)",
                            color: "var(--ui-text)", fontSize: "15px", fontFamily: "var(--font-sans)",
                            outline: "none", boxSizing: "border-box",
                          }}
                        />
                        <button
                          onClick={() => void handleUpdatePassword()}
                          disabled={!passwordCurrent || !passwordNext || savingPassword}
                          style={{
                            alignSelf: "flex-start",
                            padding: "9px 16px", borderRadius: "999px",
                            border: "none", background: "var(--ui-primary)", color: "#fff",
                            fontFamily: "var(--font-sans)", fontSize: "13px", fontWeight: 700,
                            cursor: "pointer", opacity: passwordCurrent && passwordNext && !savingPassword ? 1 : 0.45,
                          }}
                        >
                          {savingPassword ? "..." : t("updatePassword")}
                        </button>
                      </div>
                    </div>

                    <div style={{
                      border: "1px solid var(--ui-border)",
                      borderRadius: "16px",
                      background: "var(--ui-panel)",
                      padding: "14px",
                    }}>
                      <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                        {t("account")}
                      </div>
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        <button
                          onClick={() => setEditingProfile(true)}
                          style={{
                            padding: "7px 16px", borderRadius: "100px",
                            border: "1px solid var(--ui-border-strongest)",
                            background: "transparent", color: "var(--ui-text)",
                            fontFamily: "var(--font-sans)", fontSize: "13px", fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          {t("editProfile")}
                        </button>
                        <button
                          onClick={handleLogout}
                          style={{
                            padding: "7px 16px", borderRadius: "100px",
                            border: "1px solid var(--ui-border-strongest)",
                            background: "transparent", color: "var(--ui-danger)",
                            fontFamily: "var(--font-sans)", fontSize: "13px", fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          {t("logout")}
                        </button>
                        <button
                          onClick={handleDeleteAccount}
                          style={{
                            padding: "7px 16px", borderRadius: "100px",
                            border: "1px solid var(--ui-danger)",
                            background: "transparent", color: "var(--ui-danger)",
                            fontFamily: "var(--font-sans)", fontSize: "13px", fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          {t("deleteAccount")}
                        </button>
                      </div>
                      <div style={{ marginTop: "8px", fontSize: "12px", color: "var(--ui-muted)" }}>
                        {t("deleteAccountDesc")}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {/* ── Bottom Nav ── */}
        <nav style={{
          position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)",
          width: "100%", maxWidth: "600px", height: "62px",
          background: "var(--ui-bg-glass-strong)", backdropFilter: "blur(20px)",
          borderTop: "1px solid var(--ui-border)",
          display: "flex", alignItems: "stretch", zIndex: 200,
          paddingBottom: "env(safe-area-inset-bottom)",
        }}>
          {(() => {
            const isProfileActive = page === "profile" || page === "notifications" || page === "settings"
            return ([
              { key: "home" as const, Icon: NavHomeIcon },
              { key: "search" as const, Icon: NavSearchIcon },
              { key: "compose" as const, Icon: NavComposeIcon },
              { key: "likes" as const, Icon: NavHeartIcon },
              { key: "profile" as const, Icon: NavProfileIcon },
            ]).map(({ key, Icon }) => {
              const active = key === "profile" ? isProfileActive : page === key

              return (
                <button
                  key={key}
                  onClick={() => navigateToPage(key)}
                  style={{
                    flex: 1, display: "flex", flexDirection: "column",
                    alignItems: "center", justifyContent: "center", gap: "3px",
                    border: "none", background: "transparent", cursor: "pointer",
                    color: active && key !== "compose" ? "var(--ui-text)" : "var(--ui-muted)",
                    position: "relative",
                    minHeight: "44px",
                  }}
                >
                  {active && key !== "compose" && (
                    <div style={{
                      position: "absolute", top: 0, left: "50%", transform: "translateX(-50%)",
                      width: "28px", height: "2px", borderRadius: "0 0 3px 3px",
                      background: "var(--ui-primary)",
                    }} />
                  )}
                  {key === "compose" ? (
                    <div style={{
                      width: 44, height: 44, borderRadius: "14px",
                      background: "var(--ui-primary)",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      boxShadow: "0 4px 14px var(--ui-primary-shadow)",
                      color: "#fff",
                    }}>
                      <Icon />
                    </div>
                  ) : (
                    <div
                      style={{
                        position: "relative",
                        width: 28,
                        height: 28,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "visible",
                      }}
                    >
                      <Icon active={active} />
                      {key === "profile" && <NotificationBadge count={unreadNotificationsCount} variant="nav" />}
                    </div>
                  )}
                </button>
              )
            })
          })()}
        </nav>
      </div>

      {/* ── Modals ── */}
      {quoteTarget && (
        <QuoteComposeModal
          quotedPost={quoteTarget}
          onSubmit={handleQuotePost}
          onClose={() => setQuoteTarget(null)}
          t={t}
        />
      )}
      {commentsTarget && (
        <CommentsModal
          post={commentsTarget}
          onClose={closeComments}
          onCommentCreated={handleCommentCreated}
          onCommentDeleted={handleCommentDeleted}
          onOpenTag={handleOpenTag}
          onShare={handleSharePost}
          onReport={handleReportPost}
          onDelete={handleDeletePost}
          onVotePoll={handleVotePoll}
          isPollVotePending={Boolean(commentsTarget?.id && pendingPollVotes[commentsTarget.id])}
          currentUserId={currentUser?.id}
          t={t}
          postLabels={postLabels}
        />
      )}
      {viewingProfile && currentUser && (
        <UserProfileModal
          userId={viewingProfile}
          currentUserId={currentUser.id}
          onClose={handleCloseViewingProfile}
          onLike={handleLike}
          onRepost={handleRepost}
          onBookmark={handleBookmark}
          onQuoteRepost={setQuoteTarget}
          onOpenComments={openComments}
          onDeletePost={handleDeletePost}
          onSharePost={handleSharePost}
          onReportPost={handleReportPost}
          onVotePoll={handleVotePoll}
          pendingPollVotes={pendingPollVotes}
          t={t}
          postLabels={postLabels}
          dateLocale={dateLocale}
        />
      )}
      {editingProfile && currentUser && (
        <EditProfileModal
          user={currentUser}
          onClose={() => setEditingProfile(false)}
          onSave={(user) => {
            const mergedUser = { ...currentUser, ...user }
            mutateMe({ user: mergedUser }, false)
            if (page === "profile") {
              replacePath(buildUserPath(mergedUser.username))
            }
            patchPostCollections((posts) =>
              posts.map((post) =>
                post.user_id === mergedUser.id
                  ? {
                      ...post,
                      username: mergedUser.username,
                      display_name: mergedUser.display_name,
                      avatar_url: mergedUser.avatar_url,
                      avatar_color: mergedUser.avatar_color,
                      avatar_initials: mergedUser.avatar_initials,
                    }
                  : post
              )
            )
            revalidatePostCollections()
          }}
          t={t}
        />
      )}
    </>
  )
}
