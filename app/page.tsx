"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import type { UIEvent } from "react"
import useSWR, { mutate, useSWRConfig } from "swr"
import PostCard, { type PostLabels } from "@/components/post-card"
import {
  NavHomeIcon, NavSearchIcon, NavComposeIcon, NavHeartIcon, NavProfileIcon,
  ImageIcon, XIcon, BackIcon, NavSearchIcon as SearchIcon,
} from "@/components/icons"
import type { Post, User, Comment } from "@/lib/types"
import { getTranslator, type Locale, type Translator } from "@/lib/i18n"
import { signIn } from "next-auth/react"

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
const DEFAULT_PRIVACY = {
  privateAccount: false,
  showActivityStatus: true,
  allowMessages: true,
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
  t,
}: {
  post: Post
  onClose: () => void
  onCommentCreated: (postId: string) => void
  t: Translator
}) {
  const { data } = useSWR(`/api/posts/${post.id}/comments`, fetcher, { refreshInterval: 5000 })
  const [text, setText] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const comments: Comment[] = data?.comments || []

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
              <div
                style={{
                  width: 44, height: 44, minWidth: 44, borderRadius: "50%",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "13px", fontWeight: 800, color: "#000",
                  background: post.avatar_color,
                }}
              >
                {post.avatar_initials}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "4px" }}>
                  <span style={{ fontWeight: 700, fontSize: "15px" }}>{post.display_name}</span>
                  <span style={{ color: "var(--ui-muted)", fontSize: "13px", fontFamily: "var(--font-mono)" }}>
                    @{post.username}
                  </span>
                </div>
                <div style={{ fontSize: "15px", lineHeight: 1.6, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                  {post.content}
                </div>
                {post.image_url && (
                  <img
                    src={post.image_url}
                    alt={t("post")}
                    style={{ width: "100%", borderRadius: "14px", marginTop: "10px", maxHeight: "300px", objectFit: "cover" }}
                  />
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
                <div
                  style={{
                    width: 36, height: 36, minWidth: 36, borderRadius: "50%",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: "11px", fontWeight: 800, color: "#000",
                    background: c.avatar_color,
                  }}
                >
                  {c.avatar_initials}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "2px" }}>
                    <span style={{ fontWeight: 700, fontSize: "14px" }}>{c.display_name}</span>
                    <span style={{ color: "var(--ui-muted)", fontSize: "12px", fontFamily: "var(--font-mono)" }}>
                      @{c.username}
                    </span>
                    <span style={{ color: "var(--ui-muted-2)", fontSize: "11px", fontFamily: "var(--font-mono)", marginLeft: "auto" }}>
                      {new Date(c.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  <div style={{ fontSize: "14px", lineHeight: 1.5 }}>{c.content}</div>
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
  const MAX = 280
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
              <div
                style={{
                  width: 18, height: 18, borderRadius: "50%",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "8px", fontWeight: 800, color: "#000",
                  background: quotedPost.avatar_color,
                }}
              >
                {quotedPost.avatar_initials}
              </div>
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
        <div
          style={{
            height: "100px",
            background: "linear-gradient(135deg, var(--ui-primary-tint) 0%, var(--ui-accent-tint) 100%)",
          }}
        />

        {/* Profile info */}
        <div style={{ padding: "0 20px 16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: "-30px", marginBottom: "12px" }}>
            <div
              style={{
                width: 72, height: 72, borderRadius: "50%",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: "22px", fontWeight: 800, color: "#000",
                background: user.avatar_color,
                border: "3px solid var(--ui-bg)",
              }}
            >
              {user.avatar_initials}
            </div>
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
          <div style={{ fontSize: "19px", fontWeight: 800, letterSpacing: "-0.4px" }}>{user.display_name}</div>
          <div style={{ fontSize: "13px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)", margin: "2px 0 8px" }}>
            @{user.username}
          </div>
          {user.bio && <div style={{ fontSize: "14px", lineHeight: 1.55, marginBottom: "10px" }}>{user.bio}</div>}
          <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", fontSize: "12px", color: "var(--ui-muted)", marginBottom: "12px" }}>
            {user.location && <span>{user.location}</span>}
            <span>{t("joined")} {joined}</span>
          </div>
          <div style={{ display: "flex", gap: "18px", fontSize: "13px", fontFamily: "var(--font-mono)", color: "var(--ui-muted)" }}>
            <span><strong style={{ color: "var(--ui-text)", fontFamily: "var(--font-sans)" }}>{Number(user.following_count)}</strong> {t("following")}</span>
            <span><strong style={{ color: "var(--ui-text)", fontFamily: "var(--font-sans)" }}>{Number(user.followers_count)}</strong> {t("followers")}</span>
            <span><strong style={{ color: "var(--ui-text)", fontFamily: "var(--font-sans)" }}>{Number(user.posts_count)}</strong> {t("posts")}</span>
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
                onOpenProfile={() => {}}
                onDelete={onDeletePost}
                onShare={onSharePost}
                onReport={onReportPost}
                currentUserId={currentUserId}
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
  const [displayName, setDisplayName] = useState(user.display_name)
  const [bio, setBio] = useState(user.bio || "")
  const [location, setLocation] = useState(user.location || "")
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    setSaving(true)
    const res = await fetch("/api/auth/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ displayName, bio, location }),
    })
    if (!res.ok) {
      setSaving(false)
      return
    }
    const data = await res.json()
    setSaving(false)
    onSave(data.user)
    onClose()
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
          padding: "20px 18px",
          paddingBottom: "max(20px, env(safe-area-inset-bottom))",
          animation: "slideUp 0.25s cubic-bezier(0.34,1.2,0.64,1)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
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
            disabled={saving}
            style={{
              padding: "7px 18px", borderRadius: "100px", border: "none",
              background: "var(--ui-primary)", color: "#fff",
              fontFamily: "var(--font-sans)", fontWeight: 700, fontSize: "14px",
              cursor: "pointer", opacity: saving ? 0.6 : 1,
            }}
          >
            {t("save")}
          </button>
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
      </div>
    </div>
  )
}

function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean
  onChange: () => void
  ariaLabel: string
}) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      aria-label={ariaLabel}
      onClick={onChange}
      style={{
        width: 46,
        height: 26,
        borderRadius: "999px",
        border: "1px solid var(--ui-border-strong)",
        background: checked ? "var(--ui-primary)" : "var(--ui-surface)",
        padding: 0,
        position: "relative",
        cursor: "pointer",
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
  const [page, setPage] = useState<"home" | "search" | "compose" | "likes" | "profile" | "settings">("home")
  const [activeTab, setActiveTab] = useState("for-you")
  const [quoteTarget, setQuoteTarget] = useState<Post | null>(null)
  const [commentsTarget, setCommentsTarget] = useState<Post | null>(null)
  const [viewingProfile, setViewingProfile] = useState<string | null>(null)
  const [editingProfile, setEditingProfile] = useState(false)
  const [profileTab, setProfileTab] = useState<"posts" | "bookmarks">("posts")
  const [theme, setTheme] = useState<"dark" | "light">("dark")
  const [language, setLanguage] = useState<Locale>("en")
  const [privacy, setPrivacy] = useState(DEFAULT_PRIVACY)
  const [homeHeaderHidden, setHomeHeaderHidden] = useState(false)
  const [homeHeaderHeight, setHomeHeaderHeight] = useState(0)
  const homeHeaderRef = useRef<HTMLDivElement>(null)
  const feedScrollRef = useRef<HTMLDivElement>(null)
  const lastScrollTopRef = useRef(0)
  const t = getTranslator(language)
  const postLabels = {
    youReposted: t("youReposted"),
    undoRepost: t("undoRepost"),
    repost: t("repost"),
    quotePost: t("quotePost"),
    now: t("now"),
    minutesShort: t("minutesShort"),
    hoursShort: t("hoursShort"),
    daysShort: t("daysShort"),
    postActions: t("postActions"),
    deletePostAction: t("deletePostAction"),
    sharePost: t("sharePost"),
    reportPost: t("reportPost"),
  }
  const dateLocale = language === "ru" ? "ru-RU" : "en-US"

  // Compose state
  const [draft, setDraft] = useState("")
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [posting, setPosting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Search state
  const [searchQuery, setSearchQuery] = useState("")

  // Auth check
  const { data: meData, mutate: mutateMe } = useSWR("/api/auth/me", fetcher)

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

  const syncSharedPostParam = useCallback((postId: string | null) => {
    if (typeof window === "undefined") return

    const url = new URL(window.location.href)
    if (postId) {
      url.searchParams.set("post", postId)
    } else {
      url.searchParams.delete("post")
    }

    const next = `${url.pathname}${url.search}${url.hash}`
    window.history.replaceState({}, "", next)
  }, [])

  const openComments = useCallback((post: Post) => {
    setCommentsTarget(post)
    syncSharedPostParam(post.id)
  }, [syncSharedPostParam])

  const closeComments = useCallback(() => {
    setCommentsTarget(null)
    syncSharedPostParam(null)
  }, [syncSharedPostParam])

  const handleFeedScroll = (e: UIEvent<HTMLDivElement>) => {
    if (page !== "home") return
    const current = e.currentTarget.scrollTop
    const last = lastScrollTopRef.current
    const delta = current - last

    if (current < 8) {
      setHomeHeaderHidden(false)
    } else if (delta > 8) {
      setHomeHeaderHidden(true)
    } else if (delta < -8) {
      setHomeHeaderHidden(false)
    }

    lastScrollTopRef.current = current
  }

  const currentUser: User | null = meData?.user || null

  useEffect(() => {
    if (authed !== true || commentsTarget || typeof window === "undefined") return

    const postId = new URL(window.location.href).searchParams.get("post")
    if (!postId) return

    let cancelled = false
    fetcher(`/api/posts/${postId}`)
      .then((data) => {
        if (!cancelled && data?.post) {
          setCommentsTarget(data.post as Post)
        }
      })
      .catch((error) => {
        console.error("Failed to open shared post:", error)
        if (!cancelled) {
          syncSharedPostParam(null)
        }
      })

    return () => {
      cancelled = true
    }
  }, [authed, commentsTarget, syncSharedPostParam])
  const getPostCacheKeys = useCallback(() => {
    const keys = [
      "/api/posts?tab=for-you",
      "/api/posts?tab=following",
      "/api/posts/liked",
      currentUser ? "/api/posts/bookmarked" : null,
      currentUser ? `/api/posts?userId=${currentUser.id}` : null,
      viewingProfile ? `/api/posts?userId=${viewingProfile}` : null,
      searchQuery.trim() ? `/api/posts?search=${encodeURIComponent(searchQuery)}` : null,
    ]

    return keys.filter((key): key is string => Boolean(key))
  }, [currentUser, searchQuery, viewingProfile])

  const revalidatePostCollections = useCallback(() => {
    getPostCacheKeys().forEach((key) => {
      void mutate(key)
    })
  }, [getPostCacheKeys])

  const patchPostCollections = useCallback((
    updater: (posts: Post[], key: string) => Post[],
  ) => {
    getPostCacheKeys().forEach((key) => {
      mutate(
        key,
        (prev: { posts: Post[] } | undefined) =>
          prev ? { ...prev, posts: updater(prev.posts, key) } : prev,
        false
      )
    })
  }, [getPostCacheKeys])

  const insertPostIntoCollections = useCallback((post: Post) => {
    const prepend = (posts: Post[]) => [post, ...posts.filter((existing) => existing.id !== post.id)]

    mutate(
      "/api/posts?tab=for-you",
      (prev: { posts: Post[] } | undefined) =>
        prev ? { ...prev, posts: prepend(prev.posts) } : { posts: [post] },
      false
    )

    if (currentUser) {
      mutate(
        `/api/posts?tab=following`,
        (prev: { posts: Post[] } | undefined) =>
          prev ? { ...prev, posts: prepend(prev.posts) } : { posts: [post] },
        false
      )
      mutate(
        `/api/posts?userId=${currentUser.id}`,
        (prev: { posts: Post[] } | undefined) =>
          prev ? { ...prev, posts: prepend(prev.posts) } : { posts: [post] },
        false
      )
    }
  }, [currentUser])

  // Posts data
  const { data: feedData } = useSWR(
    authed ? `/api/posts?tab=${activeTab}` : null,
    fetcher,
    { refreshInterval: 10000 }
  )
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
    authed && searchQuery.trim() ? `/api/posts?search=${encodeURIComponent(searchQuery)}` : null,
    fetcher
  )

  const feedPosts: Post[] = feedData?.posts || []
  const likedPosts: Post[] = likedData?.posts || []
  const bookmarkedPosts: Post[] = bookmarkedData?.posts || []
  const myPosts: Post[] = myPostsData?.posts || []
  const searchPosts: Post[] = searchData?.posts || []

  // Optimistic toggle helper: flips boolean field + adjusts count, then fires the real request
  const optimisticToggle = useCallback((
    postId: string,
    field: "liked" | "reposted" | "bookmarked",
    countField: "likes_count" | "reposts_count" | "bookmarks_count",
    endpoint: string,
  ) => {
    const keys = getPostCacheKeys()
    const previousEntries = keys.map((key) => [
      key,
      cache.get(key) as { posts: Post[] } | undefined,
    ] as const)

    patchPostCollections((posts, key) =>
      posts.flatMap((post) => {
        if (post.id !== postId) return [post]

        if (field === "liked" && key === "/api/posts/liked" && post.liked) return []
        if (field === "bookmarked" && key === "/api/posts/bookmarked" && post.bookmarked) return []

        return [{
          ...post,
          [field]: !post[field],
          [countField]: Math.max(0, Number(post[countField]) + (post[field] ? -1 : 1)),
        }]
      })
    )

    fetch(endpoint, { method: "POST" })
      .then(async (res) => {
        if (res.ok) return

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
  }, [cache, getPostCacheKeys, patchPostCollections, revalidatePostCollections])

  const handleLike = useCallback((postId: string) => {
    optimisticToggle(postId, "liked", "likes_count", `/api/posts/${postId}/like`)
  }, [optimisticToggle])

  const handleRepost = useCallback((postId: string) => {
    optimisticToggle(postId, "reposted", "reposts_count", `/api/posts/${postId}/repost`)
  }, [optimisticToggle])

  const handleBookmark = useCallback((postId: string) => {
    optimisticToggle(postId, "bookmarked", "bookmarks_count", `/api/posts/${postId}/bookmark`)
  }, [optimisticToggle])

  const handleCommentCreated = useCallback((postId: string) => {
    patchPostCollections((posts) =>
      posts.map((post) =>
        post.id === postId
          ? { ...post, comments_count: Number(post.comments_count) + 1 }
          : post
      )
    )
    revalidatePostCollections()
  }, [patchPostCollections, revalidatePostCollections])

  const buildPostUrl = useCallback((postId: string) => {
    if (typeof window === "undefined") return `/?post=${postId}`

    const url = new URL(window.location.href)
    url.searchParams.set("post", postId)
    return `${url.origin}${url.pathname}?${url.searchParams.toString()}`
  }, [])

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

    const keys = getPostCacheKeys()
    const previousEntries = keys.map((key) => [
      key,
      cache.get(key) as { posts: Post[] } | undefined,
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
      previousEntries.forEach(([key, value]) => {
        mutate(key, value, false)
      })
      mutateMe(previousMe, false)
      if (deletedCommentsTarget) {
        setCommentsTarget(deletedCommentsTarget)
        syncSharedPostParam(deletedCommentsTarget.id)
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
    getPostCacheKeys,
    mutateMe,
    patchPostCollections,
    quoteTarget,
    revalidatePostCollections,
    syncSharedPostParam,
    t,
  ])

  const handlePost = async () => {
    if ((!draft.trim() && !imageFile) || posting) return
    setPosting(true)

    let imageUrl = null
    if (imageFile) {
      const formData = new FormData()
      formData.append("file", imageFile)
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
      body: JSON.stringify({ content: draft, imageUrl }),
    })
    if (!res.ok) {
      setPosting(false)
      return
    }
    const data = await res.json()

    setDraft("")
    setImageFile(null)
    setImagePreview(null)
    setPosting(false)
    setPage("home")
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
    setPage("home")
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setImageFile(file)
      const reader = new FileReader()
      reader.onload = () => setImagePreview(reader.result as string)
      reader.readAsDataURL(file)
    }
  }

  const handleLogout = async () => {
    const res = await fetch("/api/auth/logout", { method: "POST" })
    if (!res.ok) return
    setPage("home")
    setQuoteTarget(null)
    closeComments()
    setViewingProfile(null)
    setEditingProfile(false)
    setSearchQuery("")
    setDraft("")
    setImageFile(null)
    setImagePreview(null)
    setAuthed(false)
    mutateMe({ user: null }, false)
  }

  const handleDeleteAccount = async () => {
    if (typeof window !== "undefined" && !window.confirm(t("deleteAccountConfirm"))) return
    const res = await fetch("/api/auth/account", { method: "DELETE" })
    if (!res.ok) return
    setPage("home")
    setQuoteTarget(null)
    closeComments()
    setViewingProfile(null)
    setEditingProfile(false)
    setSearchQuery("")
    setDraft("")
    setImageFile(null)
    setImagePreview(null)
    setAuthed(false)
    mutateMe({ user: null }, false)
  }

  if (authed === null) {
    return (
      <div style={{
        minHeight: "100vh", background: "var(--ui-bg)", color: "var(--ui-text)",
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

  const MAX = 280
  const remaining = MAX - draft.length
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
        minHeight: "100vh", maxWidth: "600px", margin: "0 auto",
        background: "var(--ui-bg)", color: "var(--ui-text)",
        fontFamily: "var(--font-sans)",
      }}>
        <div
          ref={feedScrollRef}
          onScroll={handleFeedScroll}
          style={{
            height: "100vh",
            overflowY: "auto",
            paddingBottom: "80px",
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
                {feedPosts.length === 0 ? (
                  <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
                    {t("noPostsFeed")}
                  </div>
                ) : (
                  feedPosts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      onLike={handleLike}
                      onRepost={handleRepost}
                      onBookmark={handleBookmark}
                      onQuoteRepost={setQuoteTarget}
                      onOpenComments={openComments}
                      onOpenProfile={setViewingProfile}
                      onDelete={handleDeletePost}
                      onShare={handleSharePost}
                      onReport={handleReportPost}
                      currentUserId={currentUser?.id}
                      labels={postLabels}
                    />
                  ))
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
                  <div style={{ flex: 1, fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px", textAlign: "center" }}>{t("search")}</div>
                </div>
              </div>
              <div style={{ padding: "16px 20px" }}>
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
                    onChange={(e) => setSearchQuery(e.target.value)}
                    autoFocus
                    style={{
                      flex: 1, background: "transparent", border: "none", outline: "none",
                      fontFamily: "var(--font-sans)", fontSize: "16px", color: "var(--ui-text)",
                    }}
                  />
                  {searchQuery && (
                    <button onClick={() => setSearchQuery("")} style={{
                      background: "transparent", border: "none", cursor: "pointer",
                      color: "var(--ui-muted)", fontSize: "20px", lineHeight: 1,
                    }}>
                      {"x"}
                    </button>
                  )}
                </div>
                {searchQuery.trim().length === 0 ? (
                  <div>
                    <div style={{ fontSize: "18px", fontWeight: 800, letterSpacing: "-0.5px", marginBottom: "12px" }}>{t("trending")}</div>
                    {trending.map((t) => (
                      <div
                        key={t.tag}
                        onClick={() => setSearchQuery(t.tag.slice(1))}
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
                        onOpenProfile={setViewingProfile}
                        onDelete={handleDeletePost}
                        onShare={handleSharePost}
                        onReport={handleReportPost}
                        currentUserId={currentUser?.id}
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
                  <div style={{ flex: 1, fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px", textAlign: "center" }}>{t("newPost")}</div>
                </div>
              </div>
              <div style={{ padding: "20px" }}>
                <div style={{
                  display: "flex", gap: "12px",
                  paddingBottom: "16px",
                  borderBottom: "1px solid var(--ui-border)",
                }}>
                  <div style={{
                    width: 44, height: 44, minWidth: 44, borderRadius: "50%",
                    background: currentUser.avatar_color,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: "13px", fontWeight: 800, color: "#000",
                  }}>
                    {currentUser.avatar_initials}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: "8px", marginBottom: "8px" }}>
                      <span style={{ fontSize: "15px", fontWeight: 700 }}>{currentUser.display_name}</span>
                      <span style={{ fontSize: "13px", fontFamily: "var(--font-mono)", color: "var(--ui-muted)" }}>@{currentUser.username}</span>
                    </div>
                    <textarea
                      placeholder={t("whatHappening")}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      autoFocus
                      rows={6}
                      style={{
                        width: "100%", background: "transparent", border: "none", outline: "none",
                        fontFamily: "var(--font-sans)", fontSize: "16px",
                        color: "var(--ui-text)", resize: "none", lineHeight: 1.6, minHeight: "120px",
                        boxSizing: "border-box",
                      }}
                    />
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
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <span style={{
                      fontFamily: "var(--font-mono)", fontSize: "13px",
                      color: nearLimit ? (overLimit ? "var(--ui-error)" : "var(--ui-warning)") : "var(--ui-muted)",
                    }}>
                      {remaining}
                    </span>
                    <button
                      onClick={handlePost}
                      disabled={(!draft.trim() && !imageFile) || overLimit || posting}
                      style={{
                        padding: "9px 22px", borderRadius: "100px", border: "none", cursor: "pointer",
                        fontFamily: "var(--font-sans)", fontWeight: 700, fontSize: "14px",
                        background: "var(--ui-primary)", color: "#fff",
                        opacity: (draft.trim() || imageFile) && !overLimit && !posting ? 1 : 0.4,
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
                  <div style={{ flex: 1, fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px", textAlign: "center" }}>{t("likes")}</div>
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
                      onOpenProfile={setViewingProfile}
                      onDelete={handleDeletePost}
                      onShare={handleSharePost}
                      onReport={handleReportPost}
                      currentUserId={currentUser?.id}
                      labels={postLabels}
                    />
                  ))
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
                  <div style={{ flex: 1, fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px", textAlign: "center" }}>{t("profile")}</div>
                </div>
              </div>
              <div>
                <div style={{
                  height: "100px",
            background: "linear-gradient(135deg, var(--ui-primary-tint) 0%, var(--ui-accent-tint) 100%)",
                }} />
                <div style={{ padding: "0 20px 16px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: "-30px", marginBottom: "12px" }}>
                    <div style={{
                      width: 72, height: 72, borderRadius: "50%",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: "22px", fontWeight: 800, color: "#000",
                      background: currentUser.avatar_color,
                      border: "3px solid var(--ui-bg)",
                    }}>
                      {currentUser.avatar_initials}
                    </div>
                    <div style={{ display: "flex", gap: "8px" }}>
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
                        onClick={() => setPage("settings")}
                        style={{
                          padding: "7px 16px", borderRadius: "100px",
                          border: "1px solid var(--ui-border-strongest)",
                          background: "transparent", color: "var(--ui-text)",
                          fontFamily: "var(--font-sans)", fontSize: "13px", fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {t("settings")}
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
                    </div>
                  </div>
                  <div style={{ fontSize: "19px", fontWeight: 800, letterSpacing: "-0.4px" }}>{currentUser.display_name}</div>
                  <div style={{ fontSize: "13px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)", margin: "2px 0 8px" }}>
                    @{currentUser.username}
                  </div>
                  {currentUser.bio && <div style={{ fontSize: "14px", lineHeight: 1.55, marginBottom: "10px" }}>{currentUser.bio}</div>}
                  <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", fontSize: "12px", color: "var(--ui-muted)", marginBottom: "12px" }}>
                    {currentUser.location && <span>{currentUser.location}</span>}
                    <span>{t("joined")} {new Date(currentUser.created_at).toLocaleDateString(language === "ru" ? "ru-RU" : "en-US", { month: "long", year: "numeric" })}</span>
                  </div>
                  <div style={{ display: "flex", gap: "18px", fontSize: "13px", fontFamily: "var(--font-mono)", color: "var(--ui-muted)" }}>
                    <span><strong style={{ color: "var(--ui-text)", fontFamily: "var(--font-sans)" }}>{Number(currentUser.following_count || 0)}</strong> {t("following")}</span>
                    <span><strong style={{ color: "var(--ui-text)", fontFamily: "var(--font-sans)" }}>{Number(currentUser.followers_count || 0)}</strong> {t("followers")}</span>
                    <span><strong style={{ color: "var(--ui-text)", fontFamily: "var(--font-sans)" }}>{Number(currentUser.posts_count || 0)}</strong> {t("posts")}</span>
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
                        onOpenProfile={setViewingProfile}
                        onDelete={handleDeletePost}
                        onShare={handleSharePost}
                        onReport={handleReportPost}
                        currentUserId={currentUser?.id}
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
                    onClick={() => setPage("profile")}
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
          {([
            { key: "home" as const, Icon: NavHomeIcon },
            { key: "search" as const, Icon: NavSearchIcon },
            { key: "compose" as const, Icon: NavComposeIcon },
            { key: "likes" as const, Icon: NavHeartIcon },
            { key: "profile" as const, Icon: NavProfileIcon },
          ]).map(({ key, Icon }) => (
            <button
              key={key}
              onClick={() => setPage(key)}
              style={{
                flex: 1, display: "flex", flexDirection: "column",
                alignItems: "center", justifyContent: "center", gap: "3px",
                border: "none", background: "transparent", cursor: "pointer",
                color: page === key && key !== "compose" ? "var(--ui-text)" : "var(--ui-muted)",
                position: "relative",
                minHeight: "44px",
              }}
            >
              {page === key && key !== "compose" && (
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
                <Icon active={page === key} />
              )}
            </button>
          ))}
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
          t={t}
        />
      )}
      {viewingProfile && currentUser && (
        <UserProfileModal
          userId={viewingProfile}
          currentUserId={currentUser.id}
          onClose={() => setViewingProfile(null)}
          onLike={handleLike}
          onRepost={handleRepost}
          onBookmark={handleBookmark}
          onQuoteRepost={setQuoteTarget}
          onOpenComments={openComments}
          onDeletePost={handleDeletePost}
          onSharePost={handleSharePost}
          onReportPost={handleReportPost}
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
            patchPostCollections((posts) =>
              posts.map((post) =>
                post.user_id === mergedUser.id
                  ? {
                      ...post,
                      display_name: mergedUser.display_name,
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
