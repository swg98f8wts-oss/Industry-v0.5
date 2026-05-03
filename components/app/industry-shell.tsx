"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import type { ChangeEvent, ReactNode } from "react"
import { AnimatePresence, motion } from "motion/react"
import useSWR, { mutate, useSWRConfig } from "swr"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import PostCard, { type PostLabels } from "@/components/post-card"
import { PostEmbedsBlock } from "@/components/post-embeds"
import UserAvatar from "@/components/user-avatar"
import PostActionsMenu from "@/components/post-actions-menu"
import PostPollCard from "@/components/post-poll"
import PostMediaGallery from "@/components/post-media-gallery"
import CommentActionsMenu from "@/components/comment-actions-menu"
import ImageCropModal from "@/components/image-crop-modal"
import FactCheckModal from "@/components/fact-check-modal"
import TagPill from "@/components/tag-pill"
import HomeFeed from "@/components/app/screens/home-feed"
import SearchScreen from "@/components/app/screens/search-screen"
import ComposeScreen from "@/components/app/screens/compose-screen"
import CommunitiesSearchPanel from "@/components/app/screens/communities-search-panel"
import CommunityDetailScreen from "@/components/app/screens/community-detail-screen"
import NotificationsScreen from "@/components/app/screens/notifications-screen"
import ProfileScreen, {
  ProfileActionButton,
  ProfileBanner,
  ProfileMetaChip,
  ProfileStatItem,
  PROFILE_AVATAR_SIZE,
  PROFILE_HERO_OVERLAP,
} from "@/components/app/screens/profile-screen"
import SettingsScreen from "@/components/app/screens/settings-screen"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { useCompose } from "@/hooks/use-compose"
import { useDebouncedValue } from "@/hooks/use-debounced-value"
import { useFeed } from "@/hooks/use-feed"
import { useNotifications } from "@/hooks/use-notifications"
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh"
import { useProfile } from "@/hooks/use-profile"
import type { AppPage, SearchFilter, SettingsTab } from "@/components/app/types"
import {
  NavHomeIcon, NavSearchIcon, NavComposeIcon, NavHeartIcon, NavProfileIcon,
  XIcon, BackIcon,
  HeartIcon,
  RepostIcon,
  ReplyIcon,
  BookmarkIcon,
  QuoteIcon,
  MoreIcon,
} from "@/components/icons"
import type {
  AppNotification,
  Comment,
  CommunityMember,
  CommunityMembershipRequest,
  CommunitySummary,
  Post,
  SearchTag,
  User,
} from "@/lib/types"
import { getTranslator, type Locale, type Translator } from "@/lib/i18n"
import { FACT_CHECK_API_PATH, type FactCheckResponse } from "@/lib/ai/fact-check"
import { trackPostEvent } from "@/lib/events/track"
import { extractPostEmbeds } from "@/lib/post-embeds"
import { consumeCompletedHashtags, extractHashtags, normalizeTag, toDisplayTag } from "@/lib/tags"
import { signIn } from "next-auth/react"

const FOR_YOU_FEED_KEY = "/api/posts?tab=for-you"
const FOLLOWING_FEED_KEY = "/api/posts?tab=following"
const PROFILE_EDITOR_AVATAR_LIFT = -30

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

type SocialGraphResponse = {
  users: User[]
}

const DEFAULT_PRIVACY = {
  privateAccount: false,
  allowMessages: true,
}

function getReadableErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message
    ? error.message
    : fallback
}

function getFactCheckPostPreview(post: Post) {
  const parsed = extractPostEmbeds(post.content)
  const preview = parsed.content || post.content
  return preview.length > 260 ? `${preview.slice(0, 260).trimEnd()}...` : preview
}

function AppEntrySplash({ t }: { t: Translator }) {
  return (
    <div
      aria-label={t("loading")}
      style={{
        minHeight: "100dvh",
        background: "var(--ui-bg)",
        color: "var(--ui-text)",
        display: "grid",
        placeItems: "center",
        overflow: "hidden",
        position: "relative",
      }}
    >
      <motion.div
        aria-hidden
        initial={{ opacity: 0, scale: 0.82 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: 320,
          height: 320,
          borderRadius: "50%",
          transform: "translate(-50%, -50%)",
          background: "radial-gradient(circle, var(--ui-primary-tint) 0%, transparent 70%)",
          pointerEvents: "none",
        }}
      />
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        style={{
          position: "relative",
          zIndex: 1,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: "fit-content",
          height: 48,
          paddingLeft: 22,
        }}
      >
        <motion.span
          initial={{ opacity: 0, scale: 0.72, x: 92, y: -17, rotate: -12 }}
          animate={{ opacity: 1, scale: 1, x: 0, y: -17, rotate: 0 }}
          transition={{
            opacity: { duration: 0.24, ease: "easeOut" },
            scale: { duration: 0.38, ease: [0.22, 1, 0.36, 1] },
            x: { delay: 0.34, duration: 0.62, ease: [0.22, 1, 0.36, 1] },
            rotate: { duration: 0.38, ease: [0.22, 1, 0.36, 1] },
          }}
          style={{
            position: "absolute",
            left: 0,
            top: "50%",
            transform: "translateY(-50%)",
            fontSize: "36px",
            fontWeight: 900,
            color: "var(--ui-primary)",
            letterSpacing: "-4px",
            lineHeight: 0.9,
            fontFamily: "var(--font-syne)",
          }}
        >
          /
        </motion.span>
        <motion.span
          initial={{ opacity: 0, x: 18, y: -1, filter: "blur(8px)" }}
          animate={{ opacity: 1, x: 0, y: -1, filter: "blur(0px)" }}
          transition={{ delay: 0.48, duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
          style={{
            position: "relative",
            fontSize: "28px",
            fontWeight: 800,
            letterSpacing: "-1.2px",
            color: "var(--ui-text)",
            fontFamily: "var(--font-syne)",
            lineHeight: 1,
            whiteSpace: "nowrap",
          }}
        >
          Industry
        </motion.span>
      </motion.div>
    </div>
  )
}

function formatCompactCount(value: number) {
  return value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(value)
}

const APP_SHELL_BOTTOM_OFFSET = "calc(96px + env(safe-area-inset-bottom))"

function FullPostRepostMenu({
  post,
  onRepost,
  onQuoteRepost,
  onClose,
  labels,
}: {
  post: Post
  onRepost: () => void
  onQuoteRepost: () => void
  onClose: () => void
  labels: PostLabels
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        onClose()
      }
    }

    setTimeout(() => document.addEventListener("mousedown", handler), 0)
    return () => document.removeEventListener("mousedown", handler)
  }, [onClose])

  return (
    <div
      ref={ref}
      style={{
        position: "absolute",
        bottom: "calc(100% + 6px)",
        left: 0,
        background: "var(--ui-panel-strong)",
        border: "1px solid var(--ui-border-stronger)",
        borderRadius: "16px",
        overflow: "hidden",
        minWidth: "160px",
        boxShadow: "0 8px 32px var(--ui-shadow)",
        zIndex: 300,
        animation: "menuIn 0.15s ease",
      }}
    >
      <button
        type="button"
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          width: "100%",
          padding: "13px 16px",
          border: "none",
          background: "transparent",
          cursor: "pointer",
          color: "var(--ui-success)",
          fontFamily: "var(--font-sans)",
          fontSize: "14px",
          fontWeight: 600,
          textAlign: "left",
        }}
        onClick={(event) => {
          event.stopPropagation()
          onRepost()
          onClose()
        }}
      >
        <RepostIcon size={16} />
        <span>{post.reposted ? labels.undoRepost : labels.repost}</span>
      </button>
      <button
        type="button"
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          width: "100%",
          padding: "13px 16px",
          border: "none",
          background: "transparent",
          cursor: "pointer",
          color: "var(--ui-text)",
          fontFamily: "var(--font-sans)",
          fontSize: "14px",
          fontWeight: 600,
          textAlign: "left",
        }}
        onClick={(event) => {
          event.stopPropagation()
          onQuoteRepost()
          onClose()
        }}
      >
        <QuoteIcon size={16} />
        <span>{labels.quotePost}</span>
      </button>
    </div>
  )
}

function SocialListModal({
  userId,
  type,
  currentUserId,
  onClose,
  onOpenProfile,
  t,
}: {
  userId: string
  type: "following" | "followers"
  currentUserId?: string | null
  onClose: () => void
  onOpenProfile: (userId: string, username?: string) => void
  t: Translator
}) {
  const { data } = useSWR<SocialGraphResponse>(
    `/api/users/${userId}/connections?type=${type}`,
    fetcher,
  )
  const users = data?.users || []
  const emptyLabel = type === "following" ? t("noFollowingYet") : t("noFollowersYet")

  return (
    <div
      data-disable-pull-to-refresh="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 450,
        background: "var(--ui-bg)",
      }}
    >
      <div style={{ maxWidth: "600px", margin: "0 auto", height: "100%", display: "flex", flexDirection: "column" }}>
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: 100,
            background: "var(--ui-bg-glass)",
            backdropFilter: "blur(18px)",
            borderBottom: "1px solid var(--ui-border)",
            padding: "14px 20px",
            display: "flex",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              border: "none",
              background: "var(--ui-surface)",
              color: "var(--ui-text)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <BackIcon size={18} />
          </button>
          <span style={{ flex: 1, textAlign: "center", fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px" }}>
            {type === "following" ? t("following") : t("followers")}
          </span>
          <div style={{ width: 32 }} />
        </div>

        <div style={{ flex: 1, overflowY: "auto", paddingBottom: "24px" }}>
          {!data ? (
            <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
              {t("loading")}
            </div>
          ) : users.length === 0 ? (
            <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
              {emptyLabel}
            </div>
          ) : (
            users.map((user) => (
              <button
                key={user.id}
                type="button"
                onClick={() => {
                  onClose()
                  onOpenProfile(user.id, user.username)
                }}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  padding: "14px 20px",
                  border: "none",
                  borderBottom: "1px solid var(--ui-border-subtle)",
                  background: "transparent",
                  color: "var(--ui-text)",
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                <UserAvatar
                  src={user.avatar_url}
                  initials={user.avatar_initials}
                  color={user.avatar_color}
                  size={42}
                  alt={user.display_name}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: "15px", fontWeight: 700, letterSpacing: "-0.02em" }}>
                    {user.display_name}
                  </div>
                  <div style={{ fontSize: "13px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)", overflowWrap: "anywhere" }}>
                    @{user.username}
                  </div>
                </div>
                {user.id !== currentUserId && user.is_following ? (
                  <span
                    style={{
                      padding: "6px 10px",
                      borderRadius: "999px",
                      border: "1px solid var(--ui-border-strongest)",
                      fontSize: "12px",
                      fontWeight: 700,
                      color: "var(--ui-text)",
                    }}
                  >
                    {t("following")}
                  </span>
                ) : null}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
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

function SocialAuthButton({
  disabled,
  label,
  loading,
  onClick,
}: {
  disabled?: boolean
  label: string
  loading?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        width: "100%",
        padding: "12px 14px",
        borderRadius: "100px",
        border: "1px solid var(--ui-border-stronger)",
        background: "var(--ui-panel)",
        color: "var(--ui-text)",
        fontSize: "14px",
        fontWeight: 700,
        fontFamily: "var(--font-sans)",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.7 : 1,
      }}
    >
      {loading ? "..." : label}
    </button>
  )
}

// ── Auth Screen ──
function AuthScreen({ onAuth, t }: { onAuth: () => void; t: Translator }) {
  const [mode, setMode] = useState<"login" | "register">("login")
  const [step, setStep] = useState<"auth" | "verify">("auth")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [username, setUsername] = useState("")
  const [displayName, setDisplayName] = useState("")
  const [verificationEmail, setVerificationEmail] = useState("")
  const [verificationMaskedEmail, setVerificationMaskedEmail] = useState("")
  const [verificationCode, setVerificationCode] = useState("")
  const [error, setError] = useState("")
  const [info, setInfo] = useState("")
  const [loading, setLoading] = useState(false)
  const [socialLoading, setSocialLoading] = useState<string | null>(null)
  const [resendLoading, setResendLoading] = useState(false)
  const { data: providersData } = useSWR("/api/auth/social-providers", fetcher)
  const socialProviders = {
    google: Boolean(providersData?.google),
    apple: Boolean(providersData?.apple),
    vk: Boolean(providersData?.vk),
  }
  const hasSocialProviders = socialProviders.google || socialProviders.apple || socialProviders.vk
  const authHeroLines = useMemo(
    () => [
      mode === "login" ? t("welcomeBack") : t("createAccount"),
      t("authLineStepOne"),
      t("authLineAvantGarde"),
      t("authLineRewriteFuture"),
      t("authLineBuildNext"),
    ],
    [mode, t],
  )
  const [authHeroLineIndex, setAuthHeroLineIndex] = useState(0)

  const resetAuthStep = useCallback((nextMode: "login" | "register") => {
    setMode(nextMode)
    setStep("auth")
    setError("")
    setInfo("")
    setVerificationCode("")
    setVerificationEmail("")
    setVerificationMaskedEmail("")
  }, [])

  const openVerificationStep = useCallback((nextEmail: string, maskedEmail?: string, nextInfo?: string) => {
    setStep("verify")
    setVerificationEmail(nextEmail)
    setVerificationMaskedEmail(maskedEmail || nextEmail)
    setVerificationCode("")
    setPassword("")
    setError("")
    setInfo(nextInfo || "")
  }, [])

  useEffect(() => {
    setAuthHeroLineIndex(0)
  }, [mode, step])

  useEffect(() => {
    if (step !== "auth") return

    const timeoutId = window.setTimeout(() => {
      setAuthHeroLineIndex(1)
    }, 1800)

    const intervalId = window.setInterval(() => {
      setAuthHeroLineIndex((current) => {
        if (current === 0) {
          return 1
        }

        return (current + 1) % authHeroLines.length
      })
    }, 3200)

    return () => {
      window.clearTimeout(timeoutId)
      window.clearInterval(intervalId)
    }
  }, [authHeroLines.length, step])

  useEffect(() => {
    if (typeof window === "undefined") return

    const params = new URLSearchParams(window.location.search)
    const authError = params.get("authError")
    if (!authError) return

    const message = authError === "social_not_configured"
      ? t("socialNotConfigured")
      : authError === "social_login_failed"
        ? t("socialLoginFailed")
        : t("somethingWrong")

    setError(message)
    params.delete("authError")
    const nextSearch = params.toString()
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`
    window.history.replaceState({}, "", nextUrl)
  }, [t])

  const handleSubmit = async () => {
    setError("")
    setInfo("")
    setLoading(true)
    try {
      if (step === "verify") {
        const res = await fetch("/api/auth/register/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: verificationEmail || email,
            code: verificationCode,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          setError(data.error || t("somethingWrong"))
          return
        }
        onAuth()
        return
      }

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
        if (data?.code === "EMAIL_NOT_VERIFIED" && data?.email) {
          openVerificationStep(
            data.email,
            data.maskedEmail,
            t("verifyEmailSentTo", { email: data.maskedEmail || data.email }),
          )
          return
        }
        setError(data.error || t("somethingWrong"))
        return
      }
      if (data?.requiresEmailVerification && data?.email) {
        openVerificationStep(
          data.email,
          data.maskedEmail,
          data.deliveryFailed
            ? t("verificationSendFailed")
            : t("verifyEmailSentTo", { email: data.maskedEmail || data.email }),
        )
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
    if (provider === "vk") {
      if (typeof window !== "undefined") {
        window.location.href = "/api/auth/vk/start?next=%2F"
      }
      return
    }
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

  const handleResendCode = async () => {
    const targetEmail = verificationEmail || email
    if (!targetEmail) {
      setError(t("emailRequiredForVerification"))
      return
    }

    setError("")
    setInfo("")
    setResendLoading(true)
    try {
      const res = await fetch("/api/auth/register/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || t("somethingWrong"))
        return
      }
      setVerificationMaskedEmail(data.maskedEmail || targetEmail)
      setInfo(t("verificationCodeResent", { email: data.maskedEmail || targetEmail }))
    } catch {
      setError(t("networkError"))
    } finally {
      setResendLoading(false)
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
            position: "relative", top: "-4px",
          }}>/</span>
          <span style={{ fontSize: "26px", fontWeight: 800, letterSpacing: "-1px", color: "var(--ui-text)", fontFamily: "var(--font-syne)" }}>
            Industry
          </span>
        </div>
        {step !== "verify" && (
          <div
            style={{
              minHeight: "32px",
              marginBottom: "20px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={`${mode}-${authHeroLineIndex}`}
                initial={{ opacity: 0, y: 8, filter: "blur(8px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -8, filter: "blur(8px)" }}
                transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  margin: 0,
                  textAlign: "center",
                  color: authHeroLineIndex === 0 ? "var(--ui-muted)" : "var(--ui-text-strong)",
                  fontSize: authHeroLineIndex === 0 ? "14px" : "15px",
                  fontWeight: authHeroLineIndex === 0 ? 500 : 600,
                  letterSpacing: authHeroLineIndex === 0 ? "0" : "-0.02em",
                }}
              >
                {authHeroLines[authHeroLineIndex]}
              </motion.p>
            </AnimatePresence>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void handleSubmit()
          }}
          style={{ display: "flex", flexDirection: "column", gap: step === "verify" ? "14px" : "12px" }}
        >
          {step === "auth" && mode === "login" && hasSocialProviders && (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "2px" }}>
              {socialProviders.google && (
                <GoogleAuthButton
                  loading={socialLoading === "google"}
                  onClick={() => handleSocial("google")}
                  label={t("signInWithGoogle")}
                />
              )}
              {socialProviders.apple && (
                <SocialAuthButton
                  disabled={!!socialLoading}
                  loading={socialLoading === "apple"}
                  onClick={() => handleSocial("apple")}
                  label={t("continueWithApple")}
                />
              )}
              {socialProviders.vk && (
                <SocialAuthButton
                  disabled={!!socialLoading}
                  loading={socialLoading === "vk"}
                  onClick={() => handleSocial("vk")}
                  label={t("continueWithVk")}
                />
              )}
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "2px" }}>
                <div style={{ height: 1, background: "var(--ui-border)", flex: 1 }} />
                <span style={{ fontSize: "12px", color: "var(--ui-muted)" }}>{t("orDivider")}</span>
                <div style={{ height: 1, background: "var(--ui-border)", flex: 1 }} />
              </div>
            </div>
          )}
          {step === "auth" && mode === "register" && hasSocialProviders && (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "2px" }}>
              {socialProviders.google && (
                <SocialAuthButton
                  disabled={!!socialLoading}
                  loading={socialLoading === "google"}
                  onClick={() => handleSocial("google")}
                  label={t("continueWithGoogle")}
                />
              )}
              {socialProviders.apple && (
                <SocialAuthButton
                  disabled={!!socialLoading}
                  loading={socialLoading === "apple"}
                  onClick={() => handleSocial("apple")}
                  label={t("continueWithApple")}
                />
              )}
              {socialProviders.vk && (
                <SocialAuthButton
                  disabled={!!socialLoading}
                  loading={socialLoading === "vk"}
                  onClick={() => handleSocial("vk")}
                  label={t("continueWithVk")}
                />
              )}
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "2px" }}>
                <div style={{ height: 1, background: "var(--ui-border)", flex: 1 }} />
                <span style={{ fontSize: "12px", color: "var(--ui-muted)" }}>{t("orDivider")}</span>
                <div style={{ height: 1, background: "var(--ui-border)", flex: 1 }} />
              </div>
            </div>
          )}
          {step === "auth" && mode === "register" && (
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
          {step === "auth" ? (
            <>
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
            </>
          ) : (
            <>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  color: "var(--ui-muted)",
                  fontSize: "14px",
                  textAlign: "center",
                }}
              >
                <span>{t("verifyEmailSubtitle")}</span>
                <strong
                  style={{
                    color: "var(--ui-text)",
                    fontSize: "15px",
                    fontWeight: 700,
                    letterSpacing: "-0.02em",
                  }}
                >
                  {verificationMaskedEmail || verificationEmail}
                </strong>
              </div>
              <InputOTP
                value={verificationCode}
                onChange={(value) => setVerificationCode(value.replace(/\D/g, "").slice(0, 6))}
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
                containerClassName="justify-center gap-2.5"
              >
                <InputOTPGroup className="gap-2.5">
                  {Array.from({ length: 6 }, (_, index) => (
                    <InputOTPSlot
                      key={index}
                      index={index}
                      className="!h-[54px] !w-[46px] !rounded-2xl !border !border-[color:var(--ui-border-stronger)] !bg-[color:var(--ui-panel)] !text-[18px] !font-semibold !text-[color:var(--ui-text)] !shadow-none first:!rounded-2xl last:!rounded-2xl data-[active=true]:!border-[color:var(--ui-primary)] data-[active=true]:!ring-0"
                    />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            </>
          )}
          {info && (
            <p style={{ color: "var(--ui-muted)", fontSize: "13px", textAlign: "center" }}>{info}</p>
          )}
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
            {loading ? "..." : step === "verify" ? t("verifyEmailButton") : mode === "login" ? t("signIn") : t("createAccountButton")}
          </button>
          {step === "verify" && (
            <>
              <button
                type="button"
                disabled={resendLoading}
                onClick={() => { void handleResendCode() }}
                style={{
                  width: "100%", padding: "14px", borderRadius: "100px",
                  border: "1px solid var(--ui-border-stronger)",
                  background: "var(--ui-panel)", color: "var(--ui-text)", fontSize: "14px",
                  fontWeight: 700, fontFamily: "var(--font-sans)", cursor: "pointer",
                  opacity: resendLoading ? 0.6 : 1,
                }}
              >
                {resendLoading ? "..." : t("resendVerificationCode")}
              </button>
              <button
                type="button"
                onClick={() => resetAuthStep("login")}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--ui-primary)",
                  cursor: "pointer",
                  fontFamily: "var(--font-sans)",
                  fontSize: "14px",
                  fontWeight: 600,
                }}
              >
                {t("backToSignIn")}
              </button>
            </>
          )}
        </form>
        {step === "auth" && (
          <p style={{ textAlign: "center", marginTop: "20px", fontSize: "14px", color: "var(--ui-muted)" }}>
            {mode === "login" ? t("dontHaveAccount") : t("alreadyHaveAccount")}
            <button
              onClick={() => resetAuthStep(mode === "login" ? "register" : "login")}
              style={{
                background: "none", border: "none", color: "var(--ui-primary)", cursor: "pointer",
                fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
              }}
            >
              {mode === "login" ? t("signUp") : t("signInAlt")}
            </button>
          </p>
        )}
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
  onLike,
  onRepost,
  onBookmark,
  onQuoteRepost,
  onOpenTag,
  onShare,
  onFactCheck,
  onHide,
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
  onLike: (postId: string) => void
  onRepost: (postId: string) => void
  onBookmark: (postId: string) => void
  onQuoteRepost: (post: Post) => void
  onOpenTag: (tag: string) => void
  onShare: (post: Post) => void
  onFactCheck: (post: Post) => void
  onHide: (postId: string) => void
  onReport: (postId: string) => void
  onDelete: (postId: string) => void
  onVotePoll: (postId: string, optionId: string) => void
  isPollVotePending: boolean
  currentUserId?: string | null
  t: Translator
  postLabels: PostLabels
}) {
  const { data } = useSWR(`/api/posts/${post.id}/comments`, fetcher, {
    refreshInterval: 0,
    revalidateOnFocus: false,
  })
  const [activePost, setActivePost] = useState(post)
  const [text, setText] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [showActionsMenu, setShowActionsMenu] = useState(false)
  const [showRepostMenu, setShowRepostMenu] = useState(false)
  const [activeCommentMenuId, setActiveCommentMenuId] = useState<string | null>(null)
  const commentInputRef = useRef<HTMLInputElement>(null)
  const comments: Comment[] = data?.comments || []
  const canDelete = Boolean(currentUserId && currentUserId === activePost.user_id)

  useEffect(() => {
    setActivePost((current) => current.id === post.id ? current : post)
  }, [post, post.id])

  const parsedActivePostContent = useMemo(() => extractPostEmbeds(activePost.content), [activePost.content])
  const tags = useMemo(
    () => (activePost.tags && activePost.tags.length > 0 ? activePost.tags : extractHashtags(parsedActivePostContent.content || "")),
    [activePost.tags, parsedActivePostContent.content],
  )

  const patchActivePost = useCallback((updater: (current: Post) => Post) => {
    setActivePost((current) => updater(current))
  }, [])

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
      (prev: { comments: Comment[]; nextCursor?: string | null } | undefined) => ({
        comments: [...(prev?.comments || []), data.comment],
        nextCursor: prev?.nextCursor ?? null,
      }),
      false
    )
    patchActivePost((current) => ({
      ...current,
      comments_count: Number(current.comments_count) + 1,
    }))
    onCommentCreated(post.id)
  }

  const handleDeleteComment = async (commentId: string) => {
    const res = await fetch(`/api/comments/${commentId}`, { method: "DELETE" })
    if (!res.ok) {
      return
    }

    await mutate(
      `/api/posts/${post.id}/comments`,
      (prev: { comments: Comment[]; nextCursor?: string | null } | undefined) => ({
        comments: (prev?.comments || []).filter((comment) => comment.id !== commentId),
        nextCursor: prev?.nextCursor ?? null,
      }),
      false,
    )
    patchActivePost((current) => ({
      ...current,
      comments_count: Math.max(0, Number(current.comments_count) - 1),
    }))
    setActiveCommentMenuId(null)
    onCommentDeleted(post.id)
  }

  const handleToggleCommentLike = async (commentId: string) => {
    const previous = comments

    await mutate(
      `/api/posts/${post.id}/comments`,
      (prev: { comments: Comment[]; nextCursor?: string | null } | undefined) => ({
        comments: (prev?.comments || []).map((comment) =>
          comment.id === commentId
            ? {
                ...comment,
                liked: !comment.liked,
                likes_count: Math.max(0, Number(comment.likes_count) + (comment.liked ? -1 : 1)),
              }
            : comment,
        ),
        nextCursor: prev?.nextCursor ?? null,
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
      data-ru-font="text"
      style={{
        position: "fixed", inset: 0, zIndex: 500,
        background: "var(--ui-overlay)", backdropFilter: "blur(6px)",
        display: "flex", alignItems: "flex-end",
        fontFamily: "var(--font-sans)",
      }}
      onClick={onClose}
    >
      <div
        data-ru-font="text"
        style={{
          width: "100%", maxWidth: "600px", margin: "0 auto",
          background: "var(--ui-panel)",
          borderRadius: "24px 24px 0 0",
          border: "1px solid var(--ui-border-strong)",
          borderBottom: "none",
          maxHeight: "90vh", display: "flex", flexDirection: "column",
          animation: "slideUp 0.25s cubic-bezier(0.34,1.2,0.64,1)",
          fontFamily: "var(--font-sans)",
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

        <div data-ru-font="text" style={{ flex: 1, overflowY: "auto", padding: "0", fontFamily: "var(--font-sans)" }}>
          {/* Original post */}
          <div data-ru-font="text" style={{ padding: "16px 18px", borderBottom: "1px solid var(--ui-border)", fontFamily: "var(--font-sans)" }}>
            <div style={{ display: "flex", gap: "12px" }}>
              <UserAvatar
                src={post.avatar_url}
                initials={post.avatar_initials}
                color={post.avatar_color}
                size={44}
                alt={activePost.display_name}
              />
                <div style={{ flex: 1 }}>
                  <div style={{ position: "relative", paddingRight: "38px", marginBottom: "4px" }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                      <div style={{ display: "flex", alignItems: "baseline", gap: "6px", flexWrap: "wrap", minWidth: 0, flex: 1 }}>
                        <span style={{ fontWeight: 700, fontSize: "15px" }}>{activePost.display_name}</span>
                        <span style={{ color: "var(--ui-muted)", fontSize: "13px", fontFamily: "var(--font-mono)", overflowWrap: "anywhere" }}>
                          @{activePost.username}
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
                        onDelete={canDelete ? () => onDelete(activePost.id) : undefined}
                        onShare={() => onShare(activePost)}
                        onFactCheck={() => onFactCheck(activePost)}
                        onHide={!canDelete ? () => onHide(activePost.id) : undefined}
                        onReport={!canDelete ? () => onReport(activePost.id) : undefined}
                        onClose={() => setShowActionsMenu(false)}
                        labels={postLabels}
                        position="bottom-right"
                      />
                    )}
                  </div>
                </div>
                {parsedActivePostContent.content && (
                  <div
                    data-ru-font="text"
                    style={{
                      fontSize: "15px",
                      lineHeight: 1.6,
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                      fontFamily: "var(--font-sans)",
                    }}
                  >
                    {parsedActivePostContent.content}
                  </div>
                )}
                <PostEmbedsBlock
                  content={activePost.content}
                  labels={{
                    showWidget: postLabels.showWidget,
                    hideWidget: postLabels.hideWidget,
                    openSource: postLabels.openSource,
                    unsupportedWidget: postLabels.unsupportedWidget,
                  }}
                />
                {!activePost.poll && tags.length > 0 && (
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
                <PostMediaGallery post={activePost} maxHeight={300} />
                {activePost.poll && (
                  <PostPollCard
                    poll={activePost.poll}
                    onVote={(optionId) => onVotePoll(activePost.id, optionId)}
                    isSubmitting={isPollVotePending}
                    labels={{ vote: t("vote"), votes: t("votes") }}
                  />
                )}
                {activePost.poll && tags.length > 0 && (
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
                <div style={{ display: "flex", gap: "4px", marginTop: "12px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation()
                      patchActivePost((current) => ({
                        ...current,
                        liked: !current.liked,
                        likes_count: Math.max(0, Number(current.likes_count) + (current.liked ? -1 : 1)),
                      }))
                      onLike(activePost.id)
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      padding: "6px 10px",
                      borderRadius: "100px",
                      border: "none",
                      background: "transparent",
                      cursor: "pointer",
                      fontFamily: "var(--font-mono)",
                      fontSize: "12px",
                      fontWeight: 500,
                      color: activePost.liked ? "var(--ui-danger)" : "var(--ui-muted)",
                    }}
                  >
                    <HeartIcon filled={activePost.liked} /> {formatCompactCount(Number(activePost.likes_count))}
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation()
                      commentInputRef.current?.focus()
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      padding: "6px 10px",
                      borderRadius: "100px",
                      border: "none",
                      background: "transparent",
                      cursor: "pointer",
                      fontFamily: "var(--font-mono)",
                      fontSize: "12px",
                      fontWeight: 500,
                      color: "var(--ui-muted)",
                    }}
                  >
                    <ReplyIcon /> {formatCompactCount(Number(activePost.comments_count))}
                  </button>
                  <div style={{ position: "relative" }}>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        setShowActionsMenu(false)
                        setShowRepostMenu((value) => !value)
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "5px",
                        padding: "6px 10px",
                        borderRadius: "100px",
                        border: "none",
                        background: "transparent",
                        cursor: "pointer",
                        fontFamily: "var(--font-mono)",
                        fontSize: "12px",
                        fontWeight: 500,
                        color: activePost.reposted ? "var(--ui-success)" : "var(--ui-muted)",
                      }}
                    >
                      <RepostIcon /> {formatCompactCount(Number(activePost.reposts_count))}
                    </button>
                    {showRepostMenu && (
                      <FullPostRepostMenu
                        post={activePost}
                        onRepost={() => {
                          patchActivePost((current) => ({
                            ...current,
                            reposted: !current.reposted,
                            reposts_count: Math.max(0, Number(current.reposts_count) + (current.reposted ? -1 : 1)),
                          }))
                          onRepost(activePost.id)
                        }}
                        onQuoteRepost={() => onQuoteRepost(activePost)}
                        onClose={() => setShowRepostMenu(false)}
                        labels={postLabels}
                      />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation()
                      patchActivePost((current) => ({
                        ...current,
                        bookmarked: !current.bookmarked,
                      }))
                      onBookmark(activePost.id)
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      padding: "6px 10px",
                      borderRadius: "100px",
                      border: "none",
                      background: "transparent",
                      cursor: "pointer",
                      fontFamily: "var(--font-mono)",
                      fontSize: "12px",
                      fontWeight: 500,
                      color: activePost.bookmarked ? "var(--ui-primary)" : "var(--ui-muted)",
                    }}
                  >
                    <BookmarkIcon filled={activePost.bookmarked} />
                  </button>
                </div>
                <div style={{ display: "flex", gap: "16px", marginTop: "12px", fontSize: "12px", fontFamily: "var(--font-mono)", color: "var(--ui-muted)" }}>
                  <span>{Number(activePost.comments_count)} {t("replies")}</span>
                  <span>{Number(activePost.reposts_count)} {t("reposts")}</span>
                  <span style={{ color: activePost.liked ? "var(--ui-danger)" : undefined }}>
                    {activePost.liked ? "♥" : "♡"} {Number(activePost.likes_count)}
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
              <div
                key={c.id}
                data-ru-font="text"
                style={{
                  display: "flex",
                  gap: "12px",
                  padding: "14px 18px",
                  borderBottom: "1px solid var(--ui-border-subtle)",
                  fontFamily: "var(--font-sans)",
                }}
              >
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
                  <div data-ru-font="text" style={{ fontSize: "14px", lineHeight: 1.5, fontFamily: "var(--font-sans)" }}>
                    {c.content}
                  </div>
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
            ref={commentInputRef}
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
  onOpenFollowing,
  onOpenFollowers,
  onLike,
  onRepost,
  onBookmark,
  onQuoteRepost,
  onOpenComments,
  onDeletePost,
  onSharePost,
  onFactCheckPost,
  onHidePost,
  onReportPost,
  hiddenPostIdSet,
  onVotePoll,
  pendingPollVotes,
  t,
  postLabels,
  dateLocale,
}: {
  userId: string
  currentUserId: string
  onClose: () => void
  onOpenFollowing: () => void
  onOpenFollowers: () => void
  onLike: (id: string) => void
  onRepost: (id: string) => void
  onBookmark: (id: string) => void
  onQuoteRepost: (post: Post) => void
  onOpenComments: (post: Post) => void
  onDeletePost: (id: string) => void
  onSharePost: (post: Post) => void
  onFactCheckPost: (post: Post) => void
  onHidePost: (postId: string) => void
  onReportPost: (postId: string) => void
  hiddenPostIdSet: Set<string>
  onVotePoll: (postId: string, optionId: string) => void
  pendingPollVotes: Record<string, boolean>
  t: Translator
  postLabels: PostLabels
  dateLocale: string
}) {
  const { data: userData, mutate: mutateUser } = useSWR(`/api/users/${userId}`, fetcher)
  const { data: postsData } = useSWR(`/api/posts?userId=${userId}`, fetcher)
  const user: User | null = userData?.user || null
  const posts: Post[] = useMemo(
    () => (postsData?.posts || []).filter((post: Post) => !hiddenPostIdSet.has(post.id)),
    [hiddenPostIdSet, postsData?.posts],
  )
  const isOwnProfile = userId === currentUserId

  const handleFollow = () => {
    fetch(`/api/users/${userId}/follow`, { method: "POST" })
      .then(async (res) => {
        if (!res.ok) {
          return
        }

        const data = await res.json().catch(() => null)
        mutateUser(
          (prev: { user: User } | undefined) => {
            if (!prev?.user) return prev
            const previousStatus = prev.user.follow_status || (prev.user.is_following ? "accepted" : "none")
            const nextStatus = String(
              data?.followStatus || data?.follow_status || (data?.pending ? "pending" : data?.following ? "accepted" : "none"),
            ) as User["follow_status"]
            const followerDelta =
              previousStatus === "accepted" && nextStatus !== "accepted"
                ? -1
                : previousStatus !== "accepted" && nextStatus === "accepted"
                  ? 1
                  : 0

            return {
              ...prev,
              user: {
                ...prev.user,
                is_following: Boolean(data?.following),
                follow_status: nextStatus,
                followers_count: Math.max(0, Number(prev.user.followers_count || 0) + followerDelta),
              },
            }
          },
          false,
        )
      })
      .finally(() => {
        void mutateUser()
      })
  }

  if (!user) return null

  const joined = new Date(user.created_at).toLocaleDateString(dateLocale, { month: "long", year: "numeric" })
  const metaChips = [
    ...(user.location ? [user.location] : []),
    `${t("joined")} ${joined}`,
  ]
  const isRussianLocale = dateLocale.startsWith("ru")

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
        <ProfileBanner url={user.banner_url} seed={user.username || user.id} />

        {/* Profile info */}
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
                  src={user.avatar_url}
                  initials={user.avatar_initials}
                  color={user.avatar_color}
                  size={PROFILE_AVATAR_SIZE}
                  alt={user.display_name}
                  style={{
                    border: "3px solid var(--ui-bg)",
                    boxShadow: "0 16px 34px -24px var(--ui-shadow)",
                  }}
                />
              </div>
              {!isOwnProfile && (
                <ProfileActionButton
                  onClick={handleFollow}
                  tone={user.follow_status === "accepted" || user.follow_status === "pending" ? "ghost" : "primary"}
                >
                  {user.follow_status === "pending" ? t("requested") : user.is_following ? t("following") : t("follow")}
                </ProfileActionButton>
              )}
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
                @{user.username}
              </div>
              <div
                data-ru-font="display"
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: "24px",
                  fontWeight: 800,
                  letterSpacing: "-0.05em",
                  lineHeight: 1.05,
                  marginBottom: user.bio ? "10px" : "12px",
                }}
              >
                {user.display_name}
              </div>
              {user.bio && (
                <div
                  style={{
                    fontSize: "14px",
                    lineHeight: 1.6,
                    color: "var(--ui-text-strong)",
                    maxWidth: "36ch",
                    marginBottom: "14px",
                  }}
                >
                  {user.bio}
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
                  value={Number(user.following_count)}
                  label={t("following")}
                  onClick={onOpenFollowing}
                />
                <ProfileStatItem
                  value={Number(user.followers_count)}
                  label={t("followers")}
                  onClick={onOpenFollowers}
                  borderLeft
                />
                <ProfileStatItem value={Number(user.posts_count)} label={t("posts")} borderLeft />
              </div>
            </div>
          </div>
        </div>

        {/* Tabs & Posts */}
        <div style={{ padding: "0 16px 16px" }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr",
              gap: "8px",
              padding: "6px",
              borderRadius: "22px",
              border: "1px solid var(--ui-border)",
              background: "var(--ui-surface)",
            }}
          >
            <div
              style={{
                minHeight: 44,
                borderRadius: "16px",
                border: "1px solid var(--ui-border-stronger)",
                background: "var(--ui-panel)",
                color: "var(--ui-text)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: "var(--font-sans)",
                fontSize: "14px",
                fontWeight: 700,
                letterSpacing: "-0.02em",
                boxShadow: "0 14px 24px -22px var(--ui-shadow)",
              }}
            >
              {t("posts")}
            </div>
          </div>
        </div>

        <div style={{ paddingBottom: "80px" }}>
          {posts.length === 0 ? (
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
                  @{user.username}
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
                  {t("noPostsYet")}
                </div>
                <div style={{ color: "var(--ui-muted)", fontSize: "13px", lineHeight: 1.5, maxWidth: "30ch" }}>
                  {isRussianLocale
                    ? "Когда здесь появятся посты, они соберутся в этой ленте."
                    : "When posts appear, they will collect here in this feed."}
                </div>
              </div>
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
                onFactCheck={onFactCheckPost}
                onHide={onHidePost}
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

  useEffect(() => {
    if (typeof document === "undefined") return

    const previousBodyOverflow = document.body.style.overflow
    const previousHtmlOverflow = document.documentElement.style.overflow

    document.body.style.overflow = "hidden"
    document.documentElement.style.overflow = "hidden"

    return () => {
      document.body.style.overflow = previousBodyOverflow
      document.documentElement.style.overflow = previousHtmlOverflow
    }
  }, [])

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
          display: "flex", alignItems: "stretch", justifyContent: "flex-end",
          paddingTop: "max(12px, env(safe-area-inset-top))",
          overscrollBehavior: "contain",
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
            overflow: "hidden",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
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
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              padding: "20px 18px 16px",
              borderBottom: "1px solid var(--ui-border)",
              background: "var(--ui-panel)",
              flexShrink: 0,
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
            <span style={{ flex: 1, textAlign: "center", fontSize: "16px", fontWeight: 800 }}>{t("editProfile")}</span>
            <button
              onClick={handleSave}
              disabled={saving || avatarUploading || bannerUploading || !displayName.trim() || !username.trim()}
              style={{
                padding: "7px 18px", borderRadius: "100px", border: "none",
                background: "var(--ui-primary)", color: "#fff",
                fontFamily: "var(--font-sans)", fontWeight: 700, fontSize: "14px",
                cursor: "pointer", opacity: saving || avatarUploading || bannerUploading || !displayName.trim() || !username.trim() ? 0.6 : 1,
                flexShrink: 0,
              }}
            >
              {t("save")}
            </button>
          </div>
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              overscrollBehavior: "contain",
              WebkitOverflowScrolling: "touch",
              touchAction: "pan-y",
              padding: "16px 18px max(20px, env(safe-area-inset-bottom))",
            }}
          >
            <div style={{ marginBottom: "18px" }}>
              <div
                style={{
                  position: "relative",
                  overflow: "visible",
                }}
              >
                <div
                  style={{
                    overflow: "hidden",
                    borderRadius: "18px",
                    border: "1px solid var(--ui-border)",
                    background: "var(--ui-surface)",
                  }}
                >
                  <ProfileBanner url={bannerUrl} seed={username || user.username || user.id} />
                </div>
              </div>
              <div style={{ position: "relative", zIndex: 1, padding: "0 14px", marginTop: `${PROFILE_EDITOR_AVATAR_LIFT}px` }}>
                <UserAvatar
                  src={avatarUrl}
                  initials={user.avatar_initials}
                  color={user.avatar_color}
                  size={PROFILE_AVATAR_SIZE}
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
            zoomOut: t("zoomOut"),
            zoomIn: t("zoomIn"),
          }}
          onClose={handleCropClose}
          onApply={handleCropApply}
        />
      )}
    </>
  )
}

function _ToggleSwitch({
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
export default function IndustryShell({ children }: { children?: ReactNode }) {
  const { cache } = useSWRConfig()
  const router = useRouter()
  const pathname = usePathname() || "/"
  const searchParams = useSearchParams()
  const eventInviteQueryToken = searchParams.get("invite")
  const latestPathnameRef = useRef(pathname)
  const postRouteRequestIdRef = useRef(0)
  const commentsTargetRef = useRef<Post | null>(null)
  const commentsReturnPathRef = useRef<string | null>(null)
  latestPathnameRef.current = pathname
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [allowInitialReveal, setAllowInitialReveal] = useState(false)
  const [page, setPage] = useState<AppPage>("home")
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("appearance")
  const [quoteTarget, setQuoteTarget] = useState<Post | null>(null)
  const [commentsTarget, setCommentsTarget] = useState<Post | null>(null)
  const [factCheckTarget, setFactCheckTarget] = useState<Post | null>(null)
  const [factCheckResult, setFactCheckResult] = useState<FactCheckResponse | null>(null)
  const [factCheckError, setFactCheckError] = useState<string | null>(null)
  const [factChecking, setFactChecking] = useState(false)
  const [commentsReturnPath, setCommentsReturnPath] = useState<string | null>(null)
  const [socialListView, setSocialListView] = useState<{
    userId: string
    type: "following" | "followers"
  } | null>(null)
  const [hiddenPostIds, setHiddenPostIds] = useState<string[]>([])
  const [theme, setTheme] = useState<"dark" | "light">("dark")
  const [language, setLanguage] = useState<Locale>("en")
  const [privacy, setPrivacy] = useState(DEFAULT_PRIVACY)
  const [searchFilter, setSearchFilter] = useState<SearchFilter>("posts")
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [activeCommunityId, setActiveCommunityId] = useState<string | null>(null)
  const [eventInviteId, setEventInviteId] = useState<string | null>(null)
  const [eventInviteToken, setEventInviteToken] = useState<string | null>(null)
  const [communityComposeTarget, setCommunityComposeTarget] = useState<CommunitySummary | null>(null)
  const [creatingCommunity, setCreatingCommunity] = useState(false)
  const [showCommunityRequests, setShowCommunityRequests] = useState(false)
  const [pendingCommunityMembershipActions, setPendingCommunityMembershipActions] = useState<Record<string, boolean>>({})
  const [resolvingCommunityRequests, setResolvingCommunityRequests] = useState<Record<string, boolean>>({})
  const [updatingCommunityMemberRoles, setUpdatingCommunityMemberRoles] = useState<Record<string, boolean>>({})
  const [searchQuery, setSearchQuery] = useState("")
  const [emailDraft, setEmailDraft] = useState("")
  const [emailCurrentPassword, setEmailCurrentPassword] = useState("")
  const [passwordCurrent, setPasswordCurrent] = useState("")
  const [passwordNext, setPasswordNext] = useState("")
  const [emailVerificationPending, setEmailVerificationPending] = useState(false)
  const [emailVerificationMaskedEmail, setEmailVerificationMaskedEmail] = useState("")
  const [emailVerificationCode, setEmailVerificationCode] = useState("")
  const [verifyingEmailChange, setVerifyingEmailChange] = useState(false)
  const [resendingEmailChange, setResendingEmailChange] = useState(false)
  const [passwordVerificationPending, setPasswordVerificationPending] = useState(false)
  const [passwordVerificationMaskedEmail, setPasswordVerificationMaskedEmail] = useState("")
  const [passwordVerificationCode, setPasswordVerificationCode] = useState("")
  const [verifyingPasswordChange, setVerifyingPasswordChange] = useState(false)
  const [resendingPasswordChange, setResendingPasswordChange] = useState(false)
  const [savingEmail, setSavingEmail] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [loggingOutAllDevices, setLoggingOutAllDevices] = useState(false)
  const [isSavingPrivacy, setSavingPrivacy] = useState(false)
  const [resolvingFollowRequests, setResolvingFollowRequests] = useState<Record<string, boolean>>({})
  const {
    viewingProfile,
    setViewingProfile,
    viewingProfileUsername,
    setViewingProfileUsername,
    editingProfile,
    setEditingProfile,
    profileTab,
    setProfileTab,
    clearViewingProfile,
  } = useProfile()
  const {
    draft,
    draftTags,
    mediaFiles,
    showPollBuilder,
    pollOptions,
    mentionQuery,
    mentionRange,
    slashQuery,
    slashRange,
    pendingPollVotes,
    setPendingPollVotes,
    posting,
    setPosting,
    fileInputRef,
    composeTextareaRef,
    syncMentionState,
    handleDraftChange,
    handleRemoveDraftTag,
    handleMentionSelect,
    handleSlashActionSelect,
    handleComposeKeyDown,
    handleFileSelect,
    handleRemoveMedia,
    handlePollOptionChange,
    handleAddPollOption,
    handleRemovePollOption,
    handleTogglePollBuilder,
    resetCompose,
  } = useCompose()
  const deferredFeedRevalidateTimerRef = useRef<number | null>(null)
  const {
    activeTab,
    setActiveTab,
    homeHeaderHidden,
    homeHeaderHeight,
    homeHeaderRef,
    feedScrollRef,
    handleFeedScroll,
    forYouFeedPages,
    mutateForYouFeed,
    feedPosts,
    isFeedLoading,
    hasFeedError,
    isForYouLoadingMore,
    refreshActiveFeed,
  } = useFeed({ authed, page })
  const {
    notificationSettingsData,
    notificationMode,
    notificationAccounts,
    notifications,
    unreadNotificationsCount,
    isClearingNotifications,
    clearNotifications,
    savingNotificationMode,
    changeNotificationMode,
    pendingNotificationAccounts,
    toggleNotificationAccount,
    mutateNotifications,
    mutateUnreadNotifications,
  } = useNotifications({
    authed,
    page,
    deferUnreadUntilSettled: page === "home" && isFeedLoading && !hasFeedError,
  })
  const {
    data: privacySettingsData,
    mutate: mutatePrivacySettings,
  } = useSWR(
    authed && page === "settings" ? "/api/settings/privacy" : null,
    fetcher,
    {
      dedupingInterval: 10_000,
      revalidateOnFocus: false,
    },
  )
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
    factCheckPost: t("factCheckPost"),
    hidePostAction: t("hidePostAction"),
    reportPost: t("reportPost"),
    vote: t("vote"),
    votes: t("votes"),
    showWidget: t("showWidget"),
    hideWidget: t("hideWidget"),
    openSource: t("openSource"),
    unsupportedWidget: t("unsupportedWidget"),
  }
  const factCheckLabels = {
    title: t("factCheckTitle"),
    checking: t("factCheckChecking"),
    close: t("close"),
    sources: t("factCheckSources"),
    noSources: t("factCheckNoSources"),
    disclaimer: t("factCheckDisclaimer"),
    loadFailed: t("factCheckLoadFailed"),
    retry: t("tryAgain"),
    verdictSupported: t("factCheckVerdictSupported"),
    verdictLikely: t("factCheckVerdictLikely"),
    verdictMixed: t("factCheckVerdictMixed"),
    verdictUnsupported: t("factCheckVerdictUnsupported"),
    verdictInsufficient: t("factCheckVerdictInsufficient"),
    confidenceLow: t("factCheckConfidenceLow"),
    confidenceMedium: t("factCheckConfidenceMedium"),
    confidenceHigh: t("factCheckConfidenceHigh"),
    limitations: t("factCheckLimitations"),
    checkedAt: t("factCheckCheckedAt"),
  }
  const dateLocale = language === "ru" ? "ru-RU" : "en-US"
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 300)

  // Auth check
  const { data: meData, mutate: mutateMe } = useSWR("/api/auth/me", fetcher)
  const { data: mentionData } = useSWR(
    authed && page === "compose" && mentionQuery
      ? `/api/users/search?q=${encodeURIComponent(mentionQuery)}`
      : null,
    fetcher
  )
  const {
    data: searchAccountsData,
    mutate: mutateSearchAccounts,
    isLoading: isSearchAccountsLoading,
    isValidating: isSearchAccountsValidating,
  } = useSWR(
    authed && page === "search" && searchFilter === "accounts" && debouncedSearchQuery.trim()
      ? `/api/users/search?q=${encodeURIComponent(debouncedSearchQuery)}&full=1`
      : null,
    fetcher
  )
  const {
    data: searchTagsData,
    isLoading: isSearchTagsLoading,
    isValidating: isSearchTagsValidating,
  } = useSWR(
    authed && page === "search" && searchFilter === "tags" && debouncedSearchQuery.trim() && !activeTag
      ? `/api/search/tags?q=${encodeURIComponent(debouncedSearchQuery)}`
      : null,
    fetcher
  )
  const { data: trendingSearchData } = useSWR(
    authed && page === "search" && !debouncedSearchQuery.trim() && !activeTag
      ? "/api/search/trending"
      : null,
    fetcher,
    {
      refreshInterval: 0,
      revalidateOnFocus: false,
    },
  )
  const {
    data: tagPostsData,
    isLoading: isTagPostsLoading,
    isValidating: isTagPostsValidating,
  } = useSWR(
    authed && page === "search" && searchFilter === "tags" && activeTag
      ? `/api/posts?tag=${encodeURIComponent(normalizeTag(activeTag))}`
      : null,
    fetcher
  )
  const {
    data: myCommunitiesData,
    error: myCommunitiesError,
    isLoading: isMyCommunitiesLoading,
    isValidating: isMyCommunitiesValidating,
  } = useSWR(
    authed && page === "search" && searchFilter === "communities" && !activeCommunityId && !debouncedSearchQuery.trim()
      ? "/api/communities?scope=mine"
      : null,
    fetcher,
  )
  const {
    data: discoverCommunitiesData,
    error: discoverCommunitiesError,
    isLoading: isDiscoverCommunitiesLoading,
    isValidating: isDiscoverCommunitiesValidating,
  } = useSWR(
    authed && page === "search" && searchFilter === "communities" && !activeCommunityId && !debouncedSearchQuery.trim()
      ? "/api/communities?scope=discover"
      : null,
    fetcher,
  )
  const {
    data: communitySearchData,
    error: communitySearchError,
    isLoading: isCommunitySearchLoading,
    isValidating: isCommunitySearchValidating,
  } = useSWR(
    authed && page === "search" && searchFilter === "communities" && !activeCommunityId && debouncedSearchQuery.trim()
      ? `/api/communities?scope=discover&search=${encodeURIComponent(debouncedSearchQuery)}`
      : null,
    fetcher,
  )
  const activeCommunityDetailKey =
    authed && activeCommunityId
      ? `/api/communities/${encodeURIComponent(activeCommunityId)}`
      : null
  const {
    data: activeCommunityData,
    error: activeCommunityError,
    isLoading: isActiveCommunityLoading,
  } = useSWR(
    activeCommunityDetailKey,
    fetcher,
  )
  const activeCommunityPostsKey =
    authed && activeCommunityId && activeCommunityData?.community?.can_read
      ? `/api/communities/${encodeURIComponent(activeCommunityId)}/posts`
      : null
  const {
    data: activeCommunityPostsData,
    error: activeCommunityPostsError,
    isLoading: isActiveCommunityPostsLoading,
    isValidating: isActiveCommunityPostsValidating,
  } = useSWR(
    activeCommunityPostsKey,
    fetcher,
  )
  const activeCommunityRequestsKey =
    authed && activeCommunityId && showCommunityRequests && activeCommunityData?.community?.can_manage_requests
      ? `/api/communities/${encodeURIComponent(activeCommunityId)}/requests`
      : null
  const {
    data: activeCommunityRequestsData,
    error: activeCommunityRequestsError,
    isLoading: isActiveCommunityRequestsLoading,
  } = useSWR(
    activeCommunityRequestsKey,
    fetcher,
  )
  const activeCommunityMembersKey =
    authed && activeCommunityId && showCommunityRequests && activeCommunityData?.community?.can_manage_requests
      ? `/api/communities/${encodeURIComponent(activeCommunityId)}/members`
      : null
  const {
    data: activeCommunityMembersData,
    error: activeCommunityMembersError,
    isLoading: isActiveCommunityMembersLoading,
  } = useSWR(
    activeCommunityMembersKey,
    fetcher,
  )

  useEffect(() => {
    if (meData) {
      setAuthed(!!meData.user)
    }
  }, [meData])

  useEffect(() => {
    const timerId = window.setTimeout(() => {
      setAllowInitialReveal(true)
    }, 950)

    return () => {
      window.clearTimeout(timerId)
    }
  }, [])

  useEffect(() => {
    if (typeof window === "undefined") return
    const savedTheme = localStorage.getItem("theme")
    if (savedTheme === "light" || savedTheme === "dark") setTheme(savedTheme)
    const savedLang = localStorage.getItem("lang")
    if (savedLang === "ru" || savedLang === "en") setLanguage(savedLang)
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
    if (!privacySettingsData) {
      return
    }

    setPrivacy({
      privateAccount: Boolean(privacySettingsData.privateAccount),
      allowMessages: Boolean(privacySettingsData.allowMessages),
    })
  }, [privacySettingsData])

  const currentUser: User | null = meData?.user || null
  useEffect(() => {
    setHiddenPostIds([])
  }, [currentUser?.id])

  const buildPostPath = useCallback((postId: string) => `/post/${encodeURIComponent(postId)}`, [])
  const buildUserPath = useCallback((username: string) => `/u/${encodeURIComponent(username)}`, [])
  const buildTagPath = useCallback((tag: string) => `/tag/${encodeURIComponent(normalizeTag(tag))}`, [])
  const buildCommunityPath = useCallback((communityId: string) => `/communities/${encodeURIComponent(communityId)}`, [])

  const replacePath = useCallback((path: string) => {
    if (pathname === path) return
    router.replace(path, { scroll: false })
  }, [pathname, router])

  const pushPath = useCallback((path: string) => {
    if (pathname === path) return
    router.push(path, { scroll: false })
  }, [pathname, router])

  const getBasePath = useCallback((options?: { excludeOverlayProfile?: boolean }) => {
    if (!options?.excludeOverlayProfile && viewingProfileUsername) {
      return buildUserPath(viewingProfileUsername)
    }

    if (activeCommunityId) {
      return buildCommunityPath(activeCommunityId)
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

    if (page === "search") {
      return "/search"
    }

    if (page === "compose") {
      return "/compose"
    }

    if (page === "likes") {
      return "/likes"
    }

    return "/"
  }, [activeCommunityId, activeTag, buildCommunityPath, buildTagPath, buildUserPath, currentUser?.username, page, searchFilter, viewingProfileUsername])

  const syncUiStateToPath = useCallback((nextPathname: string) => {
    const segments = nextPathname.split("/").filter(Boolean)

    if (nextPathname === "/search") {
      setPage("search")
      setActiveTag(null)
      setActiveCommunityId(null)
      setEventInviteId(null)
      setEventInviteToken(null)
      setShowCommunityRequests(false)
      clearViewingProfile()
      return
    }

    if (nextPathname === "/compose") {
      setPage("compose")
      clearViewingProfile()
      return
    }

    if (nextPathname === "/likes") {
      setPage("likes")
      clearViewingProfile()
      return
    }

    if (nextPathname === "/settings") {
      setPage("settings")
      clearViewingProfile()
      return
    }

    if (nextPathname === "/notifications") {
      setPage("notifications")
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
        setActiveCommunityId(null)
        setEventInviteId(null)
        setEventInviteToken(null)
        setShowCommunityRequests(false)
        clearViewingProfile()
        return
      }
    }

    if (segments[0] === "communities" && segments[1]) {
      setPage("search")
      setSearchFilter("communities")
      setActiveTag(null)
      setActiveCommunityId(decodeURIComponent(segments[1]))
      setEventInviteId(null)
      setEventInviteToken(null)
      setShowCommunityRequests(false)
      clearViewingProfile()
      return
    }

    if (segments[0] === "events" && segments[1]) {
      setPage("search")
      setSearchFilter("events")
      setActiveTag(null)
      setActiveCommunityId(null)
      setEventInviteId(decodeURIComponent(segments[1]))
      setEventInviteToken(eventInviteQueryToken)
      setShowCommunityRequests(false)
      clearViewingProfile()
      return
    }

    if (segments[0] === "u" && segments[1] && currentUser?.username === decodeURIComponent(segments[1])) {
      setPage("profile")
      setEventInviteId(null)
      setEventInviteToken(null)
      clearViewingProfile()
      return
    }

    setActiveCommunityId(null)
    setEventInviteId(null)
    setEventInviteToken(null)
    setShowCommunityRequests(false)
    clearViewingProfile()
    setPage("home")
  }, [clearViewingProfile, currentUser?.username, eventInviteQueryToken])

  useEffect(() => {
    commentsTargetRef.current = commentsTarget
    if (!commentsTarget) {
      commentsReturnPathRef.current = null
      setCommentsReturnPath(null)
    }
  }, [commentsTarget])

  const openComments = useCallback((
    post: Post,
    historyMode: "push" | "replace" | "none" = "push",
    options?: { trackEvent?: boolean },
  ) => {
    if (options?.trackEvent !== false) {
      trackPostEvent({ postId: post.id, eventType: "open_comments" }, { minIntervalMs: 3_000 })
    }

    commentsTargetRef.current = post
    setCommentsTarget(post)

    if (historyMode !== "none") {
      commentsReturnPathRef.current = pathname
      setCommentsReturnPath(pathname)
    }

    if (historyMode === "push") {
      pushPath(buildPostPath(post.id))
    } else if (historyMode === "replace") {
      replacePath(buildPostPath(post.id))
    }
  }, [buildPostPath, pathname, pushPath, replacePath])

  const closeComments = useCallback((historyMode: "replace" | "none" = "replace") => {
    const targetPath = commentsReturnPathRef.current || commentsReturnPath || getBasePath()
    postRouteRequestIdRef.current += 1
    commentsTargetRef.current = null
    commentsReturnPathRef.current = null
    setCommentsTarget(null)
    syncUiStateToPath(targetPath)

    if (historyMode === "replace") {
      replacePath(targetPath)
    }
  }, [commentsReturnPath, getBasePath, replacePath, syncUiStateToPath])

  const openPostById = useCallback(async (
    postId: string,
    historyMode: "push" | "replace" | "none" = "push",
    options?: { trackEvent?: boolean },
    expectedPathname?: string,
    expectedRequestId?: number,
  ) => {
    const data = await fetcher(`/api/posts/${postId}`)
    if (expectedPathname && latestPathnameRef.current !== expectedPathname) {
      return
    }
    if (expectedRequestId && postRouteRequestIdRef.current !== expectedRequestId) {
      return
    }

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
  }, [
    buildUserPath,
    clearViewingProfile,
    currentUser?.id,
    currentUser?.username,
    pushPath,
    replacePath,
    setViewingProfile,
    setViewingProfileUsername,
  ])

  const mentionUsers = useMemo<User[]>(() => mentionData?.users || [], [mentionData])
  const hiddenPostIdSet = useMemo(() => new Set(hiddenPostIds), [hiddenPostIds])
  const filterHiddenPosts = useCallback((posts: Post[]) => (
    posts.filter((post) => !hiddenPostIdSet.has(post.id))
  ), [hiddenPostIdSet])
  const searchAccounts: User[] = searchAccountsData?.users || []
  const searchTags: SearchTag[] = searchTagsData?.tags || []
  const myCommunities: CommunitySummary[] = myCommunitiesData?.communities || []
  const discoverCommunities: CommunitySummary[] = discoverCommunitiesData?.communities || []
  const communitySearchResults: CommunitySummary[] = communitySearchData?.communities || []
  const activeCommunity: CommunitySummary | null = activeCommunityData?.community || null
  const isCommunityDetailActive =
    page === "search" && searchFilter === "communities" && Boolean(activeCommunityId)
  const activeCommunityPosts: Post[] = useMemo(
    () => filterHiddenPosts(activeCommunityPostsData?.posts || []),
    [activeCommunityPostsData?.posts, filterHiddenPosts],
  )
  const activeCommunityRequests: CommunityMembershipRequest[] = activeCommunityRequestsData?.requests || []
  const activeCommunityMembers: CommunityMember[] = activeCommunityMembersData?.members || []
  const communitiesPanelError =
    debouncedSearchQuery.trim().length > 0
      ? communitySearchError
      : myCommunitiesError || discoverCommunitiesError
  const communitiesPanelErrorMessage =
    communitiesPanelError
      ? getReadableErrorMessage(communitiesPanelError, t("somethingWrong"))
      : null
  const activeCommunityPostsErrorMessage =
    activeCommunityPostsError
      ? getReadableErrorMessage(activeCommunityPostsError, t("communityPostsLoadFailed"))
      : null
  const activeCommunityRequestsErrorMessage =
    activeCommunityRequestsError
      ? getReadableErrorMessage(activeCommunityRequestsError, t("communityRequestsLoadFailed"))
      : null
  const activeCommunityMembersErrorMessage =
    activeCommunityMembersError
      ? getReadableErrorMessage(activeCommunityMembersError, t("communityMembersLoadFailed"))
      : null
  const tagPosts: Post[] = useMemo(
    () => filterHiddenPosts(tagPostsData?.posts || []),
    [filterHiddenPosts, tagPostsData?.posts],
  )
  const trendingTags = useMemo(() => (
    (trendingSearchData?.tags as SearchTag[] | undefined)?.map((tag) => ({
      tag: tag.tag,
      count: `${formatCompactCount(Number(tag.count))} ${t("postsWord")}`,
    })) || []
  ), [t, trendingSearchData?.tags])
  const trendingAccounts = useMemo(() => (
    ((trendingSearchData?.accounts as User[] | undefined) || []).map((user) => ({
      ...user,
      trend_meta:
        `${formatCompactCount(Number(user.followers_count || 0))} ${t("followers")} · ` +
        `${formatCompactCount(Number(user.posts_count || 0))} ${t("posts")}`,
    }))
  ), [t, trendingSearchData?.accounts])
  const trendingPosts = useMemo(
    () => filterHiddenPosts((trendingSearchData?.posts as Post[] | undefined) || []),
    [filterHiddenPosts, trendingSearchData?.posts],
  )
  const trimmedPollOptions = pollOptions
    .map((option) => option.trim())
    .filter((option) => option.length > 0)
  const hasPollDraft = showPollBuilder && pollOptions.some((option) => option.trim().length > 0)
  const incompletePoll = hasPollDraft && trimmedPollOptions.length < 2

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
    if (searchFilter !== "communities" && activeCommunityId) {
      setActiveCommunityId(null)
      setShowCommunityRequests(false)
    }
  }, [activeCommunityId, searchFilter])

  const applyPathState = useCallback(async (pathname: string) => {
    const routeRequestId = ++postRouteRequestIdRef.current
    const segments = pathname.split("/").filter(Boolean)

    if (pathname === "/search") {
      setPage("search")
      setActiveTag(null)
      setActiveCommunityId(null)
      setEventInviteId(null)
      setEventInviteToken(null)
      setShowCommunityRequests(false)
      setCommentsTarget(null)
      clearViewingProfile()
      return
    }

    if (pathname === "/compose") {
      setPage("compose")
      setCommentsTarget(null)
      clearViewingProfile()
      return
    }

    if (pathname === "/likes") {
      setPage("likes")
      setCommentsTarget(null)
      clearViewingProfile()
      return
    }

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
        setActiveCommunityId(null)
        setEventInviteId(null)
        setEventInviteToken(null)
        setShowCommunityRequests(false)
        setCommentsTarget(null)
        clearViewingProfile()
        return
      }
    }

    if (segments[0] === "communities" && segments[1]) {
      setPage("search")
      setSearchFilter("communities")
      setActiveTag(null)
      setActiveCommunityId(decodeURIComponent(segments[1]))
      setEventInviteId(null)
      setEventInviteToken(null)
      setShowCommunityRequests(false)
      setCommentsTarget(null)
      clearViewingProfile()
      return
    }

    if (segments[0] === "events" && segments[1]) {
      setPage("search")
      setSearchFilter("events")
      setActiveTag(null)
      setActiveCommunityId(null)
      setEventInviteId(decodeURIComponent(segments[1]))
      setEventInviteToken(eventInviteQueryToken)
      setShowCommunityRequests(false)
      setCommentsTarget(null)
      clearViewingProfile()
      return
    }

    if (segments[0] === "u" && segments[1]) {
      const username = decodeURIComponent(segments[1])
      setActiveCommunityId(null)
      setEventInviteId(null)
      setEventInviteToken(null)
      setShowCommunityRequests(false)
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
      const postId = decodeURIComponent(segments[1])

      if (commentsReturnPathRef.current && commentsReturnPathRef.current !== pathname) {
        if (commentsTargetRef.current?.id === postId) {
          return
        }

        await openPostById(postId, "none", { trackEvent: false }, pathname, routeRequestId)
        return
      }

      if (latestPathnameRef.current !== pathname) {
        return
      }

      clearViewingProfile()
      setPage("home")
      setEventInviteId(null)
      setEventInviteToken(null)
      await openPostById(postId, "none", { trackEvent: false }, pathname, routeRequestId)
      return
    }

    setActiveCommunityId(null)
    setEventInviteId(null)
    setEventInviteToken(null)
    setShowCommunityRequests(false)
    setCommentsTarget(null)
    clearViewingProfile()
    setPage("home")
  }, [clearViewingProfile, currentUser?.username, eventInviteQueryToken, openPostById, setViewingProfile, setViewingProfileUsername])

  useEffect(() => {
    if (authed !== true) return

    void applyPathState(pathname).catch((error) => {
      console.error("Failed to sync route state:", error)
      replacePath("/")
      clearViewingProfile()
      setCommentsTarget(null)
      setPage("home")
    })
  }, [applyPathState, authed, clearViewingProfile, pathname, replacePath])

  const getPostCacheKeys = useCallback(() => {
    const keys = [
      FOLLOWING_FEED_KEY,
      "/api/posts/liked",
      currentUser ? "/api/posts/bookmarked" : null,
      currentUser ? `/api/posts?userId=${currentUser.id}` : null,
      viewingProfile ? `/api/posts?userId=${viewingProfile}` : null,
      searchQuery.trim() && searchFilter === "posts" ? `/api/posts?search=${encodeURIComponent(searchQuery)}` : null,
      activeTag && searchFilter === "tags" ? `/api/posts?tag=${encodeURIComponent(normalizeTag(activeTag))}` : null,
      activeCommunityPostsKey,
    ]

    return keys.filter((key): key is string => Boolean(key))
  }, [activeCommunityPostsKey, activeTag, currentUser, searchFilter, searchQuery, viewingProfile])

  const getCommunityCacheKeys = useCallback(() => {
    const keys = [
      page === "search" && searchFilter === "communities" && !activeCommunityId && !debouncedSearchQuery.trim()
        ? "/api/communities?scope=mine"
        : null,
      page === "search" && searchFilter === "communities" && !activeCommunityId && !debouncedSearchQuery.trim()
        ? "/api/communities?scope=discover"
        : null,
      page === "search" && searchFilter === "communities" && !activeCommunityId && debouncedSearchQuery.trim()
        ? `/api/communities?scope=discover&search=${encodeURIComponent(debouncedSearchQuery)}`
        : null,
      activeCommunityDetailKey,
      activeCommunityPostsKey,
      activeCommunityRequestsKey,
      activeCommunityMembersKey,
    ]

    return keys.filter((key): key is string => Boolean(key))
  }, [
    activeCommunityDetailKey,
    activeCommunityId,
    activeCommunityMembersKey,
    activeCommunityPostsKey,
    activeCommunityRequestsKey,
    debouncedSearchQuery,
    page,
    searchFilter,
  ])

  const revalidateCommunityCollections = useCallback(async () => {
    await Promise.all(getCommunityCacheKeys().map((key) => mutate(key)))
  }, [getCommunityCacheKeys])

  const revalidatePostCollections = useCallback(() => {
    void mutateForYouFeed()
    getPostCacheKeys().forEach((key) => {
      void mutate(key)
    })
  }, [getPostCacheKeys, mutateForYouFeed])

  const schedulePostCollectionsRevalidate = useCallback((delayMs = 12_000) => {
    if (typeof window === "undefined") {
      revalidatePostCollections()
      return
    }

    if (deferredFeedRevalidateTimerRef.current !== null) {
      window.clearTimeout(deferredFeedRevalidateTimerRef.current)
    }

    deferredFeedRevalidateTimerRef.current = window.setTimeout(() => {
      deferredFeedRevalidateTimerRef.current = null
      revalidatePostCollections()
    }, delayMs)
  }, [revalidatePostCollections])

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && deferredFeedRevalidateTimerRef.current !== null) {
        window.clearTimeout(deferredFeedRevalidateTimerRef.current)
      }
    }
  }, [])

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

  const insertPostIntoCommunityCollection = useCallback((post: Post, communityId: string) => {
    const communityPostsKey = `/api/communities/${communityId}/posts`
    const communityDetailKey = `/api/communities/${communityId}`
    const prepend = (posts: Post[]) => [post, ...posts.filter((existing) => existing.id !== post.id)]

    mutate(
      communityPostsKey,
      (prev: PostsResponse | undefined) =>
        prev ? { ...prev, posts: prepend(prev.posts) } : { posts: [post], nextCursor: null },
      false,
    )

    mutate(
      communityDetailKey,
      (prev: { community?: CommunitySummary } | undefined) =>
        prev?.community
          ? {
              ...prev,
              community: {
                ...prev.community,
                posts_count: Number(prev.community.posts_count) + 1,
              },
            }
          : prev,
      false,
    )
  }, [])

  const {
    data: likedData,
    error: likedError,
    isLoading: isLikedLoading,
    isValidating: isLikedValidating,
    mutate: mutateLikedPosts,
  } = useSWR(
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
  const {
    data: searchData,
    isLoading: isSearchPostsLoading,
    isValidating: isSearchPostsValidating,
  } = useSWR(
    authed && page === "search" && searchFilter === "posts" && debouncedSearchQuery.trim()
      ? `/api/posts?search=${encodeURIComponent(debouncedSearchQuery)}`
      : null,
    fetcher
  )

  const likedPosts: Post[] = useMemo(
    () => filterHiddenPosts(likedData?.posts || []),
    [filterHiddenPosts, likedData?.posts],
  )
  const isLikedPageLoading = page === "likes" && (isLikedLoading || (isLikedValidating && likedData === undefined))
  const bookmarkedPosts: Post[] = useMemo(
    () => filterHiddenPosts(bookmarkedData?.posts || []),
    [bookmarkedData?.posts, filterHiddenPosts],
  )
  const myPosts: Post[] = useMemo(
    () => filterHiddenPosts(myPostsData?.posts || []),
    [filterHiddenPosts, myPostsData?.posts],
  )
  const searchPosts: Post[] = useMemo(
    () => filterHiddenPosts(searchData?.posts || []),
    [filterHiddenPosts, searchData?.posts],
  )
  const trimmedSearchQuery = searchQuery.trim()
  const trimmedDebouncedSearchQuery = debouncedSearchQuery.trim()
  const isSearchInputPending =
    page === "search" &&
    trimmedSearchQuery.length > 0 &&
    trimmedSearchQuery !== trimmedDebouncedSearchQuery
  const isSearching =
    isSearchInputPending ||
    (page === "search" && (
      (
        searchFilter === "accounts" &&
        trimmedDebouncedSearchQuery.length > 0 &&
        (searchAccountsData === undefined || isSearchAccountsLoading || isSearchAccountsValidating)
      ) ||
      (
        searchFilter === "posts" &&
        trimmedDebouncedSearchQuery.length > 0 &&
        (searchData === undefined || isSearchPostsLoading || isSearchPostsValidating)
      ) ||
      (
        searchFilter === "tags" &&
        activeTag !== null &&
        (tagPostsData === undefined || isTagPostsLoading || isTagPostsValidating)
      ) ||
      (
        searchFilter === "tags" &&
        activeTag === null &&
        trimmedDebouncedSearchQuery.length > 0 &&
        (searchTagsData === undefined || isSearchTagsLoading || isSearchTagsValidating)
      ) ||
      (
        searchFilter === "communities" &&
        activeCommunityId === null &&
        trimmedDebouncedSearchQuery.length === 0 &&
        (
          myCommunitiesData === undefined
          || discoverCommunitiesData === undefined
          || isMyCommunitiesLoading
          || isMyCommunitiesValidating
          || isDiscoverCommunitiesLoading
          || isDiscoverCommunitiesValidating
        )
      ) ||
      (
        searchFilter === "communities" &&
        activeCommunityId === null &&
        trimmedDebouncedSearchQuery.length > 0 &&
        (communitySearchData === undefined || isCommunitySearchLoading || isCommunitySearchValidating)
      )
    ))
  const visibleFeedPosts = useMemo(
    () => filterHiddenPosts(feedPosts),
    [feedPosts, filterHiddenPosts],
  )
  const openSocialList = useCallback((userId: string, type: "following" | "followers") => {
    setSocialListView({ userId, type })
  }, [])
  const closeSocialList = useCallback(() => {
    setSocialListView(null)
  }, [])
  const canUsePullToRefresh =
    authed === true &&
    page !== "compose" &&
    !commentsTarget &&
    !socialListView &&
    !viewingProfile &&
    !editingProfile

  const refreshCurrentPage = useCallback(async () => {
    if (authed !== true) {
      return
    }

    if (page === "home") {
      await refreshActiveFeed()
      return
    }

    const tasks: Array<Promise<unknown>> = []
    const trimmedSearchQuery = debouncedSearchQuery.trim()

    if (page === "search") {
      if (searchFilter === "accounts" && trimmedSearchQuery) {
        tasks.push(mutate(`/api/users/search?q=${encodeURIComponent(trimmedSearchQuery)}&full=1`))
      } else if (searchFilter === "posts" && trimmedSearchQuery) {
        tasks.push(mutate(`/api/posts?search=${encodeURIComponent(trimmedSearchQuery)}`))
      } else if (searchFilter === "tags" && activeTag) {
        tasks.push(mutate(`/api/posts?tag=${encodeURIComponent(normalizeTag(activeTag))}`))
      } else if (searchFilter === "tags" && trimmedSearchQuery) {
        tasks.push(mutate(`/api/search/tags?q=${encodeURIComponent(trimmedSearchQuery)}`))
      } else if (searchFilter === "communities" && activeCommunityId) {
        if (activeCommunityDetailKey) {
          tasks.push(mutate(activeCommunityDetailKey))
        }
        if (activeCommunityPostsKey) {
          tasks.push(mutate(activeCommunityPostsKey))
        }
        if (activeCommunityRequestsKey) {
          tasks.push(mutate(activeCommunityRequestsKey))
        }
      } else if (searchFilter === "communities" && trimmedSearchQuery) {
        tasks.push(mutate(`/api/communities?scope=discover&search=${encodeURIComponent(trimmedSearchQuery)}`))
      } else if (searchFilter === "communities") {
        tasks.push(mutate("/api/communities?scope=mine"))
        tasks.push(mutate("/api/communities?scope=discover"))
      } else {
        tasks.push(mutate("/api/search/trending"))
      }
    } else if (page === "notifications") {
      tasks.push(mutateNotifications())
      tasks.push(mutateUnreadNotifications())
    } else if (page === "profile") {
      if (currentUser?.id) {
        tasks.push(mutate("/api/auth/me"))
        tasks.push(mutate(`/api/posts?userId=${currentUser.id}`))

        if (profileTab === "bookmarks") {
          tasks.push(mutate("/api/posts/bookmarked"))
        }
      }
    } else if (page === "likes") {
      tasks.push(mutate("/api/posts/liked"))
    } else if (page === "settings") {
      tasks.push(mutate("/api/auth/me"))
      tasks.push(mutate("/api/settings/notifications"))
      tasks.push(mutate("/api/settings/privacy"))
    }

    if (tasks.length > 0) {
      await Promise.allSettled(tasks)
    }
  }, [
    activeCommunityDetailKey,
    activeCommunityId,
    activeCommunityPostsKey,
    activeCommunityRequestsKey,
    activeTag,
    authed,
    currentUser?.id,
    debouncedSearchQuery,
    mutateNotifications,
    mutateUnreadNotifications,
    page,
    profileTab,
    refreshActiveFeed,
    searchFilter,
  ])
  const {
    pullDistance,
    isPullReady,
    isPulling,
    isRefreshing: isPullRefreshing,
    handleTouchStart: handlePullTouchStart,
    handleTouchMove: handlePullTouchMove,
    handleTouchEnd: handlePullTouchEnd,
    handleTouchCancel: handlePullTouchCancel,
  } = usePullToRefresh({
    containerRef: feedScrollRef,
    enabled: canUsePullToRefresh,
    onRefresh: refreshCurrentPage,
  })
  const showPullRefreshIndicator = pullDistance > 0 || isPullRefreshing
  const pullRefreshSpacerHeight = isPullRefreshing ? 44 : pullDistance
  const pullRefreshIndicatorOffset = isPullRefreshing
    ? 28
    : Math.max(12, Math.min(44, pullDistance * 0.64))
  const pullRefreshIndicatorOpacity = isPullRefreshing
    ? 1
    : Math.min(1, pullDistance / 36)

  // Optimistic toggle helper: flips boolean field + adjusts count, then fires the real request
  const optimisticToggle = useCallback((
    postId: string,
    field: "liked" | "reposted" | "bookmarked",
    countField: "likes_count" | "reposts_count" | null,
    endpoint: string,
  ) => {
    const previousForYouPages = forYouFeedPages
    const previousCommentsTarget = commentsTarget?.id === postId ? commentsTarget : null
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
    setCommentsTarget((current) => {
      if (current?.id !== postId) {
        return current
      }

      return {
        ...current,
        [field]: !current[field],
        ...(countField ? {
          [countField]: Math.max(0, Number(current[countField]) + (current[field] ? -1 : 1)),
        } : {}),
      }
    })

    fetch(endpoint, { method: "POST" })
      .then(async (res) => {
        if (res.ok) return

        mutateForYouFeed(previousForYouPages, false)
        previousEntries.forEach(([key, value]) => {
          mutate(key, value, false)
        })
        if (previousCommentsTarget) {
          setCommentsTarget(previousCommentsTarget)
        }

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
        schedulePostCollectionsRevalidate()
      })
  }, [
    cache,
    commentsTarget,
    forYouFeedPages,
    getPostCacheKeys,
    mutateForYouFeed,
    patchPostCollections,
    schedulePostCollectionsRevalidate,
  ])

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
    schedulePostCollectionsRevalidate()
  }, [patchPostCollections, schedulePostCollectionsRevalidate])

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
    schedulePostCollectionsRevalidate()
  }, [patchPostCollections, schedulePostCollectionsRevalidate])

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

  const handleFactCheckPost = useCallback(async (post: Post) => {
    const text = extractPostEmbeds(post.content).content || post.content
    setFactCheckTarget(post)
    setFactCheckResult(null)
    setFactCheckError(null)
    setFactChecking(true)

    try {
      const response = await fetch(FACT_CHECK_API_PATH, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          postId: post.id,
          text,
          locale: language,
        }),
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        const message = data && typeof data.error === "string"
          ? data.error
          : t("factCheckLoadFailed")
        throw new Error(message)
      }

      setFactCheckResult(data as FactCheckResponse)
    } catch (error) {
      console.error("Fact check failed:", error)
      setFactCheckError(t("factCheckLoadFailed"))
    } finally {
      setFactChecking(false)
    }
  }, [language, t])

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

  const handleHidePost = useCallback((postId: string) => {
    if (!currentUser) return

    setHiddenPostIds((current) => current.includes(postId) ? current : [...current, postId])
    patchPostCollections((posts) => posts.filter((post) => post.id !== postId))

    if (commentsTarget?.id === postId) {
      closeComments()
    }

    if (quoteTarget?.id === postId) {
      setQuoteTarget(null)
    }

    trackPostEvent(
      { postId, eventType: "hide_post" },
      { oncePerSession: true },
    )
  }, [closeComments, commentsTarget?.id, currentUser, patchPostCollections, quoteTarget?.id])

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
    const targetPost =
      deletedCommentsTarget
      || deletedQuoteTarget
      || previousForYouPages.flatMap((page) => page.posts).find((post) => post.id === postId)
      || previousEntries
        .flatMap(([, value]) => value?.posts || [])
        .find((post) => post.id === postId)
    const isDeletingOwnPost = targetPost?.user_id === currentUser.id
    const isDeletingCommunityPost = Boolean(targetPost?.community?.id)

    patchPostCollections((posts) => posts.filter((post) => post.id !== postId))
    if (isDeletingOwnPost) {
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
    }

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
    if (isDeletingCommunityPost) {
      void revalidateCommunityCollections()
    }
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
    revalidateCommunityCollections,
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
    setPendingPollVotes,
  ])

  const handlePost = async () => {
    const finalized = consumeCompletedHashtags(draft.endsWith(" ") ? draft : `${draft} `)
    const finalDraft = finalized.text.trim()
    const finalTags = Array.from(new Set([...draftTags, ...finalized.tags])).slice(0, 12)
    const targetCommunityId = communityComposeTarget?.id ?? null

    if ((!finalDraft && mediaFiles.length === 0 && trimmedPollOptions.length < 2) || incompletePoll || posting) return
    setPosting(true)

    try {
      const media: Array<{ url: string; type: "image" | "video" }> = []
      for (const item of mediaFiles) {
        const formData = new FormData()
        formData.append("file", item.file)
        formData.append("scope", "posts")
        const uploadRes = await fetch("/api/upload", { method: "POST", body: formData })
        if (!uploadRes.ok) {
          throw new Error("Upload failed")
        }
        const uploadData = await uploadRes.json()
        media.push({
          url: uploadData.url,
          type: uploadData.mediaType === "video" ? "video" : "image",
        })
      }

      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: finalDraft,
          tags: finalTags,
          media,
          communityId: targetCommunityId,
          pollOptions: trimmedPollOptions.length >= 2 ? trimmedPollOptions : undefined,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        throw new Error(typeof data?.error === "string" ? data.error : "Post create failed")
      }

      const data = await res.json()

      resetCompose()
      if (targetCommunityId && data.post?.community) {
        insertPostIntoCommunityCollection(data.post as Post, targetCommunityId)
        setPage("search")
        setSearchFilter("communities")
        setActiveCommunityId(targetCommunityId)
        setCommunityComposeTarget(null)
        replacePath(buildCommunityPath(targetCommunityId))
        revalidateCommunityCollections()
      } else {
        navigateToPage("home", "replace")
        insertPostIntoCollections(data.post)
        revalidatePostCollections()
      }
    } catch (error) {
      console.error("Compose post failed:", error)
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setPosting(false)
    }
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
    setHiddenPostIds([])
    resetCompose()
    setAuthed(false)
    mutateMe({ user: null }, false)
    replacePath("/")
  }

  const handleLogoutAllDevices = useCallback(async () => {
    if (loggingOutAllDevices) return
    if (typeof window !== "undefined" && !window.confirm(t("logoutAllDevicesConfirm"))) return

    setLoggingOutAllDevices(true)

    try {
      const res = await fetch("/api/auth/logout-all", { method: "POST" })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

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
      setHiddenPostIds([])
      resetCompose()
      setAuthed(false)
      mutateMe({ user: null }, false)
      replacePath("/")

      if (typeof window !== "undefined") {
        window.alert(t("allDevicesLoggedOut"))
      }
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setLoggingOutAllDevices(false)
    }
  }, [
    clearViewingProfile,
    loggingOutAllDevices,
    mutateMe,
    replacePath,
    resetCompose,
    setEditingProfile,
    t,
  ])

  const handleSearchFollow = useCallback(async (userId: string) => {
    if (!currentUser) return

    const res = await fetch(`/api/users/${userId}/follow`, { method: "POST" })
    if (!res.ok) {
      return
    }

    const data = await res.json().catch(() => null)
    mutateSearchAccounts(
      (prev: { users: User[] } | undefined) =>
        prev ? {
          ...prev,
          users: prev.users.map((user) =>
            user.id === userId
              ? {
                  ...user,
                  is_following: Boolean(data?.following),
                  follow_status: String(data?.followStatus || data?.follow_status || (data?.pending ? "pending" : data?.following ? "accepted" : "none")) as User["follow_status"],
                }
              : user,
          ),
        } : prev,
      false,
    )
  }, [currentUser, mutateSearchAccounts])

  const navigateToPage = useCallback((
    nextPage: "home" | "search" | "compose" | "likes" | "profile" | "notifications" | "settings",
    historyMode: "push" | "replace" = "push",
  ) => {
    setPage(nextPage)

    const navigate = historyMode === "replace" ? replacePath : pushPath

    if (nextPage === "profile" && currentUser?.username) {
      setActiveCommunityId(null)
      setShowCommunityRequests(false)
      setCommunityComposeTarget(null)
      clearViewingProfile()
      navigate(buildUserPath(currentUser.username))
      return
    }

    if (nextPage === "settings") {
      setActiveCommunityId(null)
      setShowCommunityRequests(false)
      setCommunityComposeTarget(null)
      clearViewingProfile()
      navigate("/settings")
      return
    }

    if (nextPage === "notifications") {
      setActiveCommunityId(null)
      setShowCommunityRequests(false)
      setCommunityComposeTarget(null)
      clearViewingProfile()
      navigate("/notifications")
      return
    }

    if (nextPage === "search") {
      setActiveCommunityId(null)
      setShowCommunityRequests(false)
      setCommunityComposeTarget(null)
      clearViewingProfile()
      navigate("/search")
      return
    }

    if (nextPage === "compose") {
      setCommunityComposeTarget(null)
      clearViewingProfile()
      navigate("/compose")
      return
    }

    if (nextPage === "likes") {
      setActiveCommunityId(null)
      setShowCommunityRequests(false)
      setCommunityComposeTarget(null)
      clearViewingProfile()
      navigate("/likes")
      return
    }

    if (nextPage !== "profile") {
      setActiveCommunityId(null)
      setShowCommunityRequests(false)
      setCommunityComposeTarget(null)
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
    setActiveCommunityId(null)
    setShowCommunityRequests(false)
    clearViewingProfile()
    setPage("search")
    setCommentsTarget(null)
    pushPath(buildTagPath(displayTag))
  }, [buildTagPath, clearViewingProfile, pushPath])

  const handleOpenCommunity = useCallback((communityId: string) => {
    setPage("search")
    setSearchFilter("communities")
    setActiveTag(null)
    setActiveCommunityId(communityId)
    setShowCommunityRequests(false)
    clearViewingProfile()
    setCommentsTarget(null)
    pushPath(buildCommunityPath(communityId))
  }, [buildCommunityPath, clearViewingProfile, pushPath])

  const handleCloseCommunityDetail = useCallback(() => {
    setPage("search")
    setSearchFilter("communities")
    setActiveCommunityId(null)
    setShowCommunityRequests(false)
    setCommentsTarget(null)
    clearViewingProfile()
    replacePath("/search")
  }, [clearViewingProfile, replacePath])

  const handleCreateCommunity = useCallback(async (input: {
    name: string
    description: string
    visibility: CommunitySummary["visibility"]
    bannerFile?: File | null
  }) => {
    if (creatingCommunity) {
      return false
    }

    setCreatingCommunity(true)

    try {
      let bannerUrl: string | null = null
      if (input.bannerFile) {
        const formData = new FormData()
        formData.append("file", input.bannerFile)
        formData.append("scope", "banners")

        const uploadRes = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        })
        const uploadData = await uploadRes.json().catch(() => null)
        if (!uploadRes.ok || !uploadData?.url) {
          throw new Error(uploadData?.error || t("somethingWrong"))
        }

        bannerUrl = String(uploadData.url)
      }

      const res = await fetch("/api/communities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: input.name,
          description: input.description,
          visibility: input.visibility,
          ...(bannerUrl ? { bannerUrl } : {}),
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.community?.id) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      await revalidateCommunityCollections()
      setSearchQuery("")
      handleOpenCommunity(String(data.community.id))
      return true
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
      return false
    } finally {
      setCreatingCommunity(false)
    }
  }, [creatingCommunity, handleOpenCommunity, revalidateCommunityCollections, t])

  const handleJoinCommunity = useCallback(async (communityId: string) => {
    if (pendingCommunityMembershipActions[communityId]) {
      return
    }

    setPendingCommunityMembershipActions((current) => ({ ...current, [communityId]: true }))

    try {
      const res = await fetch(`/api/communities/${communityId}/join`, { method: "POST" })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      await revalidateCommunityCollections()
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setPendingCommunityMembershipActions((current) => {
        const next = { ...current }
        delete next[communityId]
        return next
      })
    }
  }, [pendingCommunityMembershipActions, revalidateCommunityCollections, t])

  const handleLeaveCommunity = useCallback(async (communityId: string) => {
    if (pendingCommunityMembershipActions[communityId]) {
      return
    }

    setPendingCommunityMembershipActions((current) => ({ ...current, [communityId]: true }))

    try {
      const res = await fetch(`/api/communities/${communityId}/leave`, { method: "POST" })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      await revalidateCommunityCollections()
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setPendingCommunityMembershipActions((current) => {
        const next = { ...current }
        delete next[communityId]
        return next
      })
    }
  }, [pendingCommunityMembershipActions, revalidateCommunityCollections, t])

  const handleUpdateCommunity = useCallback(async (input: {
    name?: string
    description?: string
    visibility?: CommunitySummary["visibility"]
    bannerUrl?: string | null
  }) => {
    if (!activeCommunityId) {
      return
    }

    try {
      const res = await fetch(`/api/communities/${activeCommunityId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      if (activeCommunityDetailKey && data?.community) {
        await mutate(activeCommunityDetailKey, { community: data.community }, false)
      }

      await revalidateCommunityCollections()
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
      throw error
    }
  }, [activeCommunityDetailKey, activeCommunityId, revalidateCommunityCollections, t])

  const handleUpdateCommunityBanner = useCallback(async (bannerUrl: string | null) => {
    await handleUpdateCommunity({ bannerUrl })
  }, [handleUpdateCommunity])

  const handleDeleteCommunity = useCallback(async () => {
    if (!activeCommunityId) {
      return
    }

    if (typeof window !== "undefined" && !window.confirm(t("communityDeleteCommunityConfirm"))) {
      return
    }

    try {
      const res = await fetch(`/api/communities/${activeCommunityId}`, {
        method: "DELETE",
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      await revalidateCommunityCollections()
      revalidatePostCollections()
      handleCloseCommunityDetail()
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
      throw error
    }
  }, [activeCommunityId, handleCloseCommunityDetail, revalidateCommunityCollections, revalidatePostCollections, t])

  const handleWriteCommunityPost = useCallback(() => {
    if (!activeCommunity) {
      return
    }

    setCommunityComposeTarget(activeCommunity)
    setPage("compose")
    pushPath("/compose")
  }, [activeCommunity, pushPath])

  const handleResolveCommunityRequest = useCallback(async (
    userId: string,
    action: "approve" | "decline",
  ) => {
    if (!activeCommunityId || resolvingCommunityRequests[userId]) {
      return
    }

    setResolvingCommunityRequests((current) => ({ ...current, [userId]: true }))

    try {
      const res = await fetch(`/api/communities/${activeCommunityId}/requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, action }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      await revalidateCommunityCollections()
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setResolvingCommunityRequests((current) => {
        const next = { ...current }
        delete next[userId]
        return next
      })
    }
  }, [activeCommunityId, revalidateCommunityCollections, resolvingCommunityRequests, t])

  const handleChangeCommunityMemberRole = useCallback(async (
    userId: string,
    role: "member" | "moderator",
  ) => {
    if (!activeCommunityId || updatingCommunityMemberRoles[userId]) {
      return
    }

    setUpdatingCommunityMemberRoles((current) => ({ ...current, [userId]: true }))

    try {
      const res = await fetch(`/api/communities/${activeCommunityId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, role }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      await revalidateCommunityCollections()
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setUpdatingCommunityMemberRoles((current) => {
        const next = { ...current }
        delete next[userId]
        return next
      })
    }
  }, [activeCommunityId, revalidateCommunityCollections, t, updatingCommunityMemberRoles])

  const handleNotificationOpen = useCallback(() => {
    navigateToPage("notifications")
  }, [navigateToPage])

  const handleNotificationClick = useCallback((notification: AppNotification) => {
    if (notification.type === "security_email_changed" || notification.type === "security_password_changed") {
      setPage("settings")
      clearViewingProfile()
      pushPath("/settings")
      return
    }

    if (notification.post_id) {
      void openPostById(notification.post_id, "push")
      return
    }

    void openProfileRoute(notification.actor.id, notification.actor.username, "push")
  }, [clearViewingProfile, openPostById, openProfileRoute, pushPath])

  const handleSetPrivacy = useCallback(async (
    value: typeof DEFAULT_PRIVACY | ((current: typeof DEFAULT_PRIVACY) => typeof DEFAULT_PRIVACY),
  ) => {
    if (isSavingPrivacy) {
      return
    }

    const nextPrivacy = typeof value === "function" ? value(privacy) : value
    const previousPrivacy = privacy

    setPrivacy(nextPrivacy)
    setSavingPrivacy(true)

    try {
      const res = await fetch("/api/settings/privacy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          privateAccount: nextPrivacy.privateAccount,
          allowMessages: nextPrivacy.allowMessages,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      await mutatePrivacySettings(data, false)
      await mutateMe(
        (prev: { user: User | null } | undefined) =>
          prev?.user
            ? {
                user: {
                  ...prev.user,
                  is_private: Boolean(data?.privateAccount),
                  allow_messages: Boolean(data?.allowMessages),
                },
              }
            : prev,
        false,
      )
    } catch (error) {
      setPrivacy(previousPrivacy)
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setSavingPrivacy(false)
    }
  }, [isSavingPrivacy, mutateMe, mutatePrivacySettings, privacy, t])

  const handleResolveFollowRequest = useCallback(async (userId: string, action: "approve" | "decline") => {
    if (resolvingFollowRequests[userId]) {
      return
    }

    setResolvingFollowRequests((current) => ({ ...current, [userId]: true }))

    try {
      const res = await fetch("/api/settings/privacy/follow-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ followerUserId: userId, action }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      await Promise.all([
        mutatePrivacySettings(),
        mutateMe(),
      ])
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setResolvingFollowRequests((current) => {
        const next = { ...current }
        delete next[userId]
        return next
      })
    }
  }, [mutateMe, mutatePrivacySettings, resolvingFollowRequests, t])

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

      setEmailVerificationPending(Boolean(data?.requiresVerification))
      setEmailVerificationMaskedEmail(String(data?.maskedEmail || emailDraft.trim()))
      setEmailVerificationCode("")
      setEmailCurrentPassword("")
      if (typeof window !== "undefined") {
        window.alert(t("emailChangeRequested", { email: String(data?.maskedEmail || emailDraft.trim()) }))
      }
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setSavingEmail(false)
    }
  }, [emailCurrentPassword, emailDraft, t])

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

      setPasswordVerificationPending(Boolean(data?.requiresVerification))
      setPasswordVerificationMaskedEmail(String(data?.maskedEmail || currentUser?.email || ""))
      setPasswordVerificationCode("")
      setPasswordCurrent("")
      setPasswordNext("")
      if (typeof window !== "undefined") {
        window.alert(t("passwordChangeRequested", { email: String(data?.maskedEmail || currentUser?.email || "") }))
      }
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setSavingPassword(false)
    }
  }, [currentUser?.email, passwordCurrent, passwordNext, t])

  const handleVerifyEmailChange = useCallback(async () => {
    if (emailVerificationCode.trim().length !== 6) return
    setVerifyingEmailChange(true)

    try {
      const res = await fetch("/api/auth/account/email/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: emailVerificationCode.trim() }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      await mutateMe(
        (prev: { user: User | null } | undefined) =>
          prev?.user
            ? { user: { ...prev.user, email: String(data?.user?.email || emailDraft.trim()) } }
            : prev,
        false,
      )
      setEmailVerificationPending(false)
      setEmailVerificationCode("")
      setEmailVerificationMaskedEmail("")
      setEmailDraft(String(data?.user?.email || emailDraft.trim()))
      if (typeof window !== "undefined") {
        window.alert(t("emailUpdated"))
      }
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setVerifyingEmailChange(false)
    }
  }, [emailDraft, emailVerificationCode, mutateMe, t])

  const handleResendEmailChange = useCallback(async () => {
    setResendingEmailChange(true)

    try {
      const res = await fetch("/api/auth/account/email/resend", { method: "POST" })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      const maskedEmail = String(data?.maskedEmail || emailVerificationMaskedEmail)
      setEmailVerificationMaskedEmail(maskedEmail)
      if (typeof window !== "undefined") {
        window.alert(t("verificationCodeResent", { email: maskedEmail }))
      }
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setResendingEmailChange(false)
    }
  }, [emailVerificationMaskedEmail, t])

  const handleVerifyPasswordChange = useCallback(async () => {
    if (passwordVerificationCode.trim().length !== 6) return
    setVerifyingPasswordChange(true)

    try {
      const res = await fetch("/api/auth/account/password/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: passwordVerificationCode.trim() }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      setPasswordVerificationPending(false)
      setPasswordVerificationCode("")
      setPasswordVerificationMaskedEmail("")
      if (typeof window !== "undefined") {
        window.alert(t("passwordUpdated"))
      }
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setVerifyingPasswordChange(false)
    }
  }, [passwordVerificationCode, t])

  const handleResendPasswordChange = useCallback(async () => {
    setResendingPasswordChange(true)

    try {
      const res = await fetch("/api/auth/account/password/resend", { method: "POST" })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("somethingWrong"))
      }

      const maskedEmail = String(data?.maskedEmail || passwordVerificationMaskedEmail)
      setPasswordVerificationMaskedEmail(maskedEmail)
      if (typeof window !== "undefined") {
        window.alert(t("verificationCodeResent", { email: maskedEmail }))
      }
    } catch (error) {
      if (typeof window !== "undefined") {
        window.alert(error instanceof Error ? error.message : t("somethingWrong"))
      }
    } finally {
      setResendingPasswordChange(false)
    }
  }, [passwordVerificationMaskedEmail, t])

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
    setHiddenPostIds([])
    resetCompose()
    setAuthed(false)
    mutateMe({ user: null }, false)
    replacePath("/")
  }

  if (authed === null || !allowInitialReveal) {
    return <AppEntrySplash t={t} />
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
        @keyframes pullRefreshSpin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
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
          onTouchStart={handlePullTouchStart}
          onTouchMove={handlePullTouchMove}
          onTouchEnd={handlePullTouchEnd}
          onTouchCancel={handlePullTouchCancel}
          style={{
            height: "100dvh",
            overflowY: "auto",
            overflowX: page === "search" && isCommunityDetailActive ? "hidden" : undefined,
            paddingBottom: APP_SHELL_BOTTOM_OFFSET,
            scrollPaddingTop: "96px",
            scrollPaddingBottom: APP_SHELL_BOTTOM_OFFSET,
            overscrollBehaviorY: "contain",
            overscrollBehaviorX: page === "search" && isCommunityDetailActive ? "none" : undefined,
            touchAction: page === "search" && isCommunityDetailActive ? "pan-y" : undefined,
            WebkitOverflowScrolling: "touch",
          }}
        >
          <div
            style={{
              position: "sticky",
              top: "10px",
              zIndex: 160,
              height: 0,
              display: "flex",
              justifyContent: "center",
              pointerEvents: "none",
              opacity: showPullRefreshIndicator ? pullRefreshIndicatorOpacity : 0,
              transition: isPulling ? "none" : "opacity 0.2s ease",
            }}
            aria-hidden="true"
          >
            <div
              style={{
                transform: `translateY(${pullRefreshIndicatorOffset}px)`,
                transition: isPulling ? "none" : "transform 0.2s ease",
                padding: "9px 12px",
                borderRadius: "999px",
                background: "var(--ui-bg-glass)",
                backdropFilter: "blur(18px)",
                border: "1px solid var(--ui-border)",
                boxShadow: "0 8px 24px var(--ui-shadow)",
                display: "inline-flex",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <span
                style={{
                  width: "18px",
                  height: "18px",
                  borderRadius: "999px",
                  border: isPullRefreshing
                    ? "2px solid var(--ui-border-stronger)"
                    : "2px solid rgba(128, 128, 128, 0.35)",
                  borderTopColor: isPullRefreshing ? "var(--ui-primary)" : "transparent",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  animation: isPullRefreshing ? "pullRefreshSpin 0.7s linear infinite" : "none",
                  color: "var(--ui-primary)",
                  fontSize: "12px",
                  fontWeight: 700,
                  transform: isPullRefreshing
                    ? "none"
                    : isPullReady
                      ? "rotate(180deg)"
                      : "rotate(0deg)",
                  transition: isPullRefreshing ? "none" : "transform 0.18s ease",
                }}
              >
                {isPullRefreshing ? "" : "↓"}
              </span>
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: 700,
                  letterSpacing: "-0.02em",
                  color: "var(--ui-text)",
                }}
              >
                {isPullRefreshing
                  ? t("refreshingFeed")
                  : isPullReady
                    ? t("releaseToRefresh")
                    : t("pullToRefresh")}
              </span>
            </div>
          </div>
          <div
            style={{
              height: pullRefreshSpacerHeight,
              transition: isPulling ? "none" : "height 0.2s ease",
            }}
            aria-hidden="true"
          />
          {/* ── HOME ── */}
          {page === "home" && (
            <HomeFeed
              activeTab={activeTab}
              onTabChange={setActiveTab}
              homeHeaderHidden={homeHeaderHidden}
              homeHeaderHeight={homeHeaderHeight}
              homeHeaderRef={homeHeaderRef}
              feedPosts={visibleFeedPosts}
              isFeedLoading={isFeedLoading}
              hasFeedError={hasFeedError}
              isForYouLoadingMore={isForYouLoadingMore}
              currentUserId={currentUser?.id}
              pendingPollVotes={pendingPollVotes}
              postLabels={postLabels}
              onLike={handleLike}
              onRepost={handleRepost}
              onBookmark={handleBookmark}
              onQuoteRepost={setQuoteTarget}
              onOpenComments={openComments}
              onOpenProfile={handleOpenProfile}
              onDelete={handleDeletePost}
              onShare={handleSharePost}
              onFactCheck={handleFactCheckPost}
              onHide={handleHidePost}
              onReport={handleReportPost}
              onVotePoll={handleVotePoll}
              t={t}
            />
          )}

          {/* ── SEARCH ── */}
          {page === "search" && isCommunityDetailActive && activeCommunity && (
            <CommunityDetailScreen
              community={activeCommunity}
              posts={activeCommunityPosts}
              requests={activeCommunityRequests}
              members={activeCommunityMembers}
              showRequests={showCommunityRequests}
              isPostsLoading={
                isActiveCommunityPostsLoading
                || (isActiveCommunityPostsValidating && activeCommunityPostsData === undefined)
              }
              isRequestsLoading={isActiveCommunityRequestsLoading}
              isMembersLoading={isActiveCommunityMembersLoading}
              postsErrorMessage={activeCommunityPostsErrorMessage}
              requestsErrorMessage={activeCommunityRequestsErrorMessage}
              membersErrorMessage={activeCommunityMembersErrorMessage}
              pendingMembershipAction={Boolean(activeCommunityId && pendingCommunityMembershipActions[activeCommunityId])}
              resolvingRequests={resolvingCommunityRequests}
              pendingRoleChanges={updatingCommunityMemberRoles}
              currentUserId={currentUser?.id}
              pendingPollVotes={pendingPollVotes}
              postLabels={postLabels}
              onBack={handleCloseCommunityDetail}
              onJoinCommunity={(communityId) => {
                void handleJoinCommunity(communityId)
              }}
              onLeaveCommunity={(communityId) => {
                void handleLeaveCommunity(communityId)
              }}
              onUpdateBanner={(bannerUrl) => {
                void handleUpdateCommunityBanner(bannerUrl)
              }}
              onUpdateCommunity={(input) => {
                void handleUpdateCommunity(input)
              }}
              onDeleteCommunity={() => {
                void handleDeleteCommunity()
              }}
              onWriteCommunity={handleWriteCommunityPost}
              onToggleRequests={() => setShowCommunityRequests((current) => !current)}
              onResolveRequest={(userId, action) => {
                void handleResolveCommunityRequest(userId, action)
              }}
              onChangeMemberRole={(userId, role) => {
                void handleChangeCommunityMemberRole(userId, role)
              }}
              onRetryPosts={() => {
                if (activeCommunityPostsKey) {
                  void mutate(activeCommunityPostsKey)
                }
              }}
              onRetryRequests={() => {
                if (activeCommunityRequestsKey) {
                  void mutate(activeCommunityRequestsKey)
                }
              }}
              onRetryMembers={() => {
                if (activeCommunityMembersKey) {
                  void mutate(activeCommunityMembersKey)
                }
              }}
              onLike={handleLike}
              onRepost={handleRepost}
              onBookmark={handleBookmark}
              onQuoteRepost={setQuoteTarget}
              onOpenComments={openComments}
              onOpenProfile={handleOpenProfile}
              onDelete={handleDeletePost}
              onShare={handleSharePost}
              onFactCheck={handleFactCheckPost}
              onHide={handleHidePost}
              onReport={handleReportPost}
              onVotePoll={handleVotePoll}
              t={t}
            />
          )}

          {page === "search" && isCommunityDetailActive && !activeCommunity && (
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
                    onClick={handleCloseCommunityDetail}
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
                  <div
                    data-ru-font="display"
                    style={{ fontFamily: "var(--font-sans)", fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px" }}
                  >
                    {t("communities")}
                  </div>
                </div>
              </div>
              <div style={{ padding: "18px 20px 0" }}>
                <div
                  style={{
                    padding: "24px 18px",
                    borderRadius: "22px",
                    border: "1px solid var(--ui-border)",
                    background: "var(--ui-panel)",
                    color: "var(--ui-muted-2)",
                    fontSize: "14px",
                    lineHeight: 1.7,
                  }}
                >
                  {isActiveCommunityLoading ? t("loading") : t("communityUnavailable")}
                </div>
                {!isActiveCommunityLoading && activeCommunityError && activeCommunityDetailKey && (
                  <button
                    type="button"
                    onClick={() => {
                      void mutate(activeCommunityDetailKey)
                    }}
                    style={{
                      marginTop: "12px",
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
                    {t("tryAgain")}
                  </button>
                )}
              </div>
            </>
          )}

          {page === "search" && !isCommunityDetailActive && (
            <SearchScreen
              isRussian={isRussian}
              isSearching={isSearching}
              searchQuery={searchQuery}
              debouncedSearchQuery={debouncedSearchQuery}
              searchFilter={searchFilter}
              activeTag={activeTag}
              searchAccounts={searchAccounts}
              searchTags={searchTags}
              searchPosts={searchPosts}
              tagPosts={tagPosts}
              trendingTags={trendingTags}
              trendingAccounts={trendingAccounts}
              trendingPosts={trendingPosts}
              currentUser={currentUser}
              currentUserId={currentUser?.id}
              pendingPollVotes={pendingPollVotes}
              postLabels={postLabels}
              onSearchQueryChange={(value) => {
                setSearchQuery(value)
                if (activeTag) {
                  setActiveTag(null)
                  replacePath("/search")
                }
              }}
              onClearSearch={() => {
                setSearchQuery("")
                setActiveTag(null)
                replacePath("/search")
              }}
              onSearchFilterChange={(filter) => {
                setSearchFilter(filter)
                if (filter !== "tags") {
                  setActiveTag(null)
                  replacePath("/search")
                }
              }}
              onClearActiveTag={() => {
                setActiveTag(null)
                replacePath("/search")
              }}
              onOpenTag={handleOpenTag}
              onSearchFollow={(userId) => {
                void handleSearchFollow(userId)
              }}
              onOpenProfile={handleOpenProfile}
              onLike={handleLike}
              onRepost={handleRepost}
              onBookmark={handleBookmark}
              onQuoteRepost={setQuoteTarget}
              onOpenComments={openComments}
              onDelete={handleDeletePost}
              onShare={handleSharePost}
              onFactCheck={handleFactCheckPost}
              onHide={handleHidePost}
              onReport={handleReportPost}
              onVotePoll={handleVotePoll}
              communitiesContent={(
                <CommunitiesSearchPanel
                  searchQuery={searchQuery}
                  isSearching={isSearching}
                  myCommunities={myCommunities}
                  discoverCommunities={discoverCommunities}
                  searchResults={communitySearchResults}
                  creatingCommunity={creatingCommunity}
                  pendingMembershipActions={pendingCommunityMembershipActions}
                  errorMessage={communitiesPanelErrorMessage}
                  onRetry={() => {
                    void revalidateCommunityCollections()
                  }}
                  onCreateCommunity={handleCreateCommunity}
                  onOpenCommunity={handleOpenCommunity}
                  onJoinCommunity={(communityId) => {
                    void handleJoinCommunity(communityId)
                  }}
                  onLeaveCommunity={(communityId) => {
                    void handleLeaveCommunity(communityId)
                  }}
                  t={t}
                />
              )}
              eventInviteId={eventInviteId}
              eventInviteToken={eventInviteToken}
              onEventInviteDismiss={() => {
                setEventInviteId(null)
                setEventInviteToken(null)
                replacePath("/search")
              }}
              t={t}
            />
          )}

          {/* ── COMPOSE ── */}
          {page === "compose" && currentUser && (
            <ComposeScreen
              currentUser={currentUser}
              draft={draft}
              draftTags={draftTags}
              mediaFiles={mediaFiles}
              mentionRange={mentionRange}
              mentionUsers={mentionUsers}
              slashQuery={slashQuery}
              showSlashMenu={Boolean(slashRange) && !mentionRange}
              showPollBuilder={showPollBuilder}
              pollOptions={pollOptions}
              trimmedPollOptions={trimmedPollOptions}
              incompletePoll={incompletePoll}
              nearLimit={nearLimit}
              overLimit={overLimit}
              remaining={remaining}
              posting={posting}
              community={communityComposeTarget}
              fileInputRef={fileInputRef}
              composeTextareaRef={composeTextareaRef}
              onDraftChange={handleDraftChange}
              onDraftClick={syncMentionState}
              onComposeKeyDown={(event) => handleComposeKeyDown(event, mentionUsers)}
              onRemoveDraftTag={handleRemoveDraftTag}
              onRemoveMedia={handleRemoveMedia}
              onMentionSelect={handleMentionSelect}
              onSlashActionSelect={handleSlashActionSelect}
              onPollOptionChange={handlePollOptionChange}
              onRemovePollOption={handleRemovePollOption}
              onAddPollOption={handleAddPollOption}
              onTogglePollBuilder={handleTogglePollBuilder}
              onFileSelect={handleFileSelect}
              onPost={handlePost}
              t={t}
              locale={language}
            />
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
                {likedError ? (
                  <div style={{ padding: "52px 20px", textAlign: "center", color: "var(--ui-muted-2)" }}>
                    <div style={{ fontSize: "15px", marginBottom: "12px" }}>
                      {t("likesLoadFailed")}
                    </div>
                    <button
                      type="button"
                      onClick={() => void mutateLikedPosts()}
                      style={{
                        border: "1px solid var(--ui-border-stronger)",
                        background: "var(--ui-surface)",
                        color: "var(--ui-text)",
                        borderRadius: "999px",
                        padding: "9px 14px",
                        fontFamily: "var(--font-sans)",
                        fontSize: "13px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {t("tryAgain")}
                    </button>
                  </div>
                ) : isLikedPageLoading ? (
                  <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                    {t("loading")}
                  </div>
                ) : likedPosts.length === 0 ? (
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
                      onFactCheck={handleFactCheckPost}
                      onHide={handleHidePost}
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
            <NotificationsScreen
              notifications={notifications}
              isClearingNotifications={isClearingNotifications}
              dateLocale={dateLocale}
              onBack={() => navigateToPage("profile", "replace")}
              onClear={() => {
                void clearNotifications()
              }}
              onOpenNotification={handleNotificationClick}
              t={t}
            />
          )}

          {/* ── PROFILE ── */}
          {page === "profile" && currentUser && (
            <ProfileScreen
              currentUser={currentUser}
              isRussian={isRussian}
              language={language}
              unreadNotificationsCount={unreadNotificationsCount}
              profileTab={profileTab}
              profilePosts={myPosts}
              bookmarkedPosts={bookmarkedPosts}
              currentUserId={currentUser?.id}
              pendingPollVotes={pendingPollVotes}
              postLabels={postLabels}
              onSetProfileTab={setProfileTab}
              onOpenNotifications={handleNotificationOpen}
              onOpenFollowing={() => openSocialList(currentUser.id, "following")}
              onOpenFollowers={() => openSocialList(currentUser.id, "followers")}
              onEditProfile={() => setEditingProfile(true)}
              onOpenSettings={() => navigateToPage("settings")}
              onLogout={handleLogout}
              onLike={handleLike}
              onRepost={handleRepost}
              onBookmark={handleBookmark}
              onQuoteRepost={setQuoteTarget}
              onOpenComments={openComments}
              onOpenProfile={handleOpenProfile}
              onDelete={handleDeletePost}
              onShare={handleSharePost}
              onFactCheck={handleFactCheckPost}
              onHide={handleHidePost}
              onReport={handleReportPost}
              onVotePoll={handleVotePoll}
              t={t}
            />
          )}

          {/* ── SETTINGS ── */}
          {page === "settings" && currentUser && (
            <SettingsScreen
              isRussian={isRussian}
              settingsTab={settingsTab}
              theme={theme}
              language={language}
              privacy={privacy}
              notificationSettingsReady={Boolean(notificationSettingsData)}
              notificationMode={notificationMode}
              notificationAccounts={notificationAccounts}
              savingNotificationMode={savingNotificationMode}
              pendingNotificationAccounts={pendingNotificationAccounts}
              pendingFollowRequests={privacySettingsData?.pendingFollowers || []}
              resolvingFollowRequests={resolvingFollowRequests}
              emailDraft={emailDraft}
              emailCurrentPassword={emailCurrentPassword}
              passwordCurrent={passwordCurrent}
              passwordNext={passwordNext}
              emailVerificationPending={emailVerificationPending}
              emailVerificationMaskedEmail={emailVerificationMaskedEmail}
              emailVerificationCode={emailVerificationCode}
              verifyingEmailChange={verifyingEmailChange}
              resendingEmailChange={resendingEmailChange}
              passwordVerificationPending={passwordVerificationPending}
              passwordVerificationMaskedEmail={passwordVerificationMaskedEmail}
              passwordVerificationCode={passwordVerificationCode}
              verifyingPasswordChange={verifyingPasswordChange}
              resendingPasswordChange={resendingPasswordChange}
              savingEmail={savingEmail}
              savingPassword={savingPassword}
              loggingOutAllDevices={loggingOutAllDevices}
              onBack={() => navigateToPage("profile", "replace")}
              onSetSettingsTab={setSettingsTab}
              onSetTheme={setTheme}
              onSetLanguage={setLanguage}
              onChangeNotificationMode={(mode) => {
                void changeNotificationMode(mode)
              }}
              onToggleNotificationAccount={(userId, enabled) => {
                void toggleNotificationAccount(userId, enabled)
              }}
              onSetPrivacy={(value) => {
                void handleSetPrivacy(value)
              }}
              onResolveFollowRequest={(userId, action) => {
                void handleResolveFollowRequest(userId, action)
              }}
              onSetEmailDraft={setEmailDraft}
              onSetEmailCurrentPassword={setEmailCurrentPassword}
              onSetPasswordCurrent={setPasswordCurrent}
              onSetPasswordNext={setPasswordNext}
              onSetEmailVerificationCode={setEmailVerificationCode}
              onVerifyEmailChange={() => {
                void handleVerifyEmailChange()
              }}
              onResendEmailChange={() => {
                void handleResendEmailChange()
              }}
              onSetPasswordVerificationCode={setPasswordVerificationCode}
              onVerifyPasswordChange={() => {
                void handleVerifyPasswordChange()
              }}
              onResendPasswordChange={() => {
                void handleResendPasswordChange()
              }}
              onUpdateEmail={() => {
                void handleUpdateEmail()
              }}
              onUpdatePassword={() => {
                void handleUpdatePassword()
              }}
              onLogout={handleLogout}
              onLogoutAllDevices={() => {
                void handleLogoutAllDevices()
              }}
              onDeleteAccount={handleDeleteAccount}
              t={t}
            />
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

      {children ? <div hidden>{children}</div> : null}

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
          onLike={handleLike}
          onRepost={handleRepost}
          onBookmark={handleBookmark}
          onQuoteRepost={setQuoteTarget}
          onOpenTag={handleOpenTag}
          onShare={handleSharePost}
          onFactCheck={handleFactCheckPost}
          onHide={handleHidePost}
          onReport={handleReportPost}
          onDelete={handleDeletePost}
          onVotePoll={handleVotePoll}
          isPollVotePending={Boolean(commentsTarget?.id && pendingPollVotes[commentsTarget.id])}
          currentUserId={currentUser?.id}
          t={t}
          postLabels={postLabels}
        />
      )}
      {factCheckTarget && (
        <FactCheckModal
          postPreview={getFactCheckPostPreview(factCheckTarget)}
          result={factCheckResult}
          loading={factChecking}
          error={factCheckError}
          labels={factCheckLabels}
          onClose={() => {
            setFactCheckTarget(null)
            setFactCheckResult(null)
            setFactCheckError(null)
            setFactChecking(false)
          }}
          onRetry={() => {
            void handleFactCheckPost(factCheckTarget)
          }}
        />
      )}
      {viewingProfile && currentUser && (
        <UserProfileModal
          userId={viewingProfile}
          currentUserId={currentUser.id}
          onClose={handleCloseViewingProfile}
          onOpenFollowing={() => openSocialList(viewingProfile, "following")}
          onOpenFollowers={() => openSocialList(viewingProfile, "followers")}
          onLike={handleLike}
          onRepost={handleRepost}
          onBookmark={handleBookmark}
          onQuoteRepost={setQuoteTarget}
          onOpenComments={openComments}
          onDeletePost={handleDeletePost}
          onSharePost={handleSharePost}
          onFactCheckPost={handleFactCheckPost}
          onHidePost={handleHidePost}
          onReportPost={handleReportPost}
          hiddenPostIdSet={hiddenPostIdSet}
          onVotePoll={handleVotePoll}
          pendingPollVotes={pendingPollVotes}
          t={t}
          postLabels={postLabels}
          dateLocale={dateLocale}
        />
      )}
      {socialListView && (
        <SocialListModal
          userId={socialListView.userId}
          type={socialListView.type}
          currentUserId={currentUser?.id}
          onClose={closeSocialList}
          onOpenProfile={(userId, username) => {
            void openProfileRoute(userId, username, "push")
          }}
          t={t}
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
