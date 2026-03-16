"use client"

import { useState, useRef, useEffect } from "react"
import { HeartIcon, RepostIcon, ReplyIcon, BookmarkIcon, QuoteIcon, MoreIcon, ShareIcon, FlagIcon, TrashIcon } from "./icons"
import type { Post } from "@/lib/types"

export type PostLabels = {
  youReposted: string
  undoRepost: string
  repost: string
  quotePost: string
  now: string
  minutesShort: string
  hoursShort: string
  daysShort: string
  postActions: string
  deletePostAction: string
  sharePost: string
  reportPost: string
}

function fmt(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n)
}

function timeAgo(dateStr: string, labels: PostLabels) {
  const now = new Date()
  const date = new Date(dateStr)
  const diff = Math.floor((now.getTime() - date.getTime()) / 1000)
  if (diff < 60) return labels.now
  if (diff < 3600) return `${Math.floor(diff / 60)}${labels.minutesShort}`
  if (diff < 86400) return `${Math.floor(diff / 3600)}${labels.hoursShort}`
  if (diff < 604800) return `${Math.floor(diff / 86400)}${labels.daysShort}`
  return date.toLocaleDateString()
}

function RepostMenu({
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
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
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
        style={{
          display: "flex", alignItems: "center", gap: "10px",
          width: "100%", padding: "13px 16px",
          border: "none", background: "transparent", cursor: "pointer",
          color: "var(--ui-success)",
          fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
          textAlign: "left",
        }}
        onClick={(e) => { e.stopPropagation(); onRepost(); onClose() }}
      >
        <RepostIcon size={16} />
        <span>{post.reposted ? labels.undoRepost : labels.repost}</span>
      </button>
      <button
        style={{
          display: "flex", alignItems: "center", gap: "10px",
          width: "100%", padding: "13px 16px",
          border: "none", background: "transparent", cursor: "pointer",
          color: "var(--ui-text)",
          fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
          textAlign: "left",
        }}
        onClick={(e) => { e.stopPropagation(); onQuoteRepost(); onClose() }}
      >
        <QuoteIcon size={16} />
        <span>{labels.quotePost}</span>
      </button>
    </div>
  )
}

function PostActionsMenu({
  canDelete,
  onDelete,
  onShare,
  onReport,
  onClose,
  labels,
}: {
  canDelete: boolean
  onDelete?: () => void
  onShare: () => void
  onReport?: () => void
  onClose: () => void
  labels: PostLabels
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    setTimeout(() => document.addEventListener("mousedown", handler), 0)
    return () => document.removeEventListener("mousedown", handler)
  }, [onClose])

  return (
    <div
      ref={ref}
      style={{
        position: "absolute",
        top: "calc(100% + 6px)",
        right: 0,
        background: "var(--ui-panel-strong)",
        border: "1px solid var(--ui-border-stronger)",
        borderRadius: "16px",
        overflow: "hidden",
        minWidth: "182px",
        boxShadow: "0 8px 32px var(--ui-shadow)",
        zIndex: 300,
        animation: "menuIn 0.15s ease",
      }}
    >
      <button
        style={{
          display: "flex", alignItems: "center", gap: "10px",
          width: "100%", padding: "13px 16px",
          border: "none", background: "transparent", cursor: "pointer",
          color: "var(--ui-text)",
          fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
          textAlign: "left",
        }}
        onClick={(e) => { e.stopPropagation(); onShare(); onClose() }}
      >
        <ShareIcon size={16} />
        <span>{labels.sharePost}</span>
      </button>
      {canDelete ? (
        <button
          style={{
            display: "flex", alignItems: "center", gap: "10px",
            width: "100%", padding: "13px 16px",
            border: "none", background: "transparent", cursor: "pointer",
            color: "var(--ui-danger)",
            fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
            textAlign: "left",
          }}
          onClick={(e) => { e.stopPropagation(); onDelete?.(); onClose() }}
        >
          <TrashIcon size={16} />
          <span>{labels.deletePostAction}</span>
        </button>
      ) : (
        <button
          style={{
            display: "flex", alignItems: "center", gap: "10px",
            width: "100%", padding: "13px 16px",
            border: "none", background: "transparent", cursor: "pointer",
            color: "var(--ui-text)",
            fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
            textAlign: "left",
          }}
          onClick={(e) => { e.stopPropagation(); onReport?.(); onClose() }}
        >
          <FlagIcon size={16} />
          <span>{labels.reportPost}</span>
        </button>
      )}
    </div>
  )
}

function QuotedPostPreview({ quoted }: { quoted: Post["quoted_post"] }) {
  if (!quoted) return null
  return (
    <div
      style={{
        border: "1px solid var(--ui-border-stronger)",
        borderRadius: "14px",
        padding: "12px 14px",
        marginBottom: "10px",
        background: "var(--ui-surface-1)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "5px" }}>
        <div
          style={{
            width: 18, height: 18, borderRadius: "50%",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "8px", fontWeight: 800, color: "#000",
            background: quoted.avatar_color,
          }}
        >
          {quoted.avatar_initials}
        </div>
        <span style={{ fontSize: "13px", fontWeight: 700 }}>{quoted.display_name}</span>
        <span style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
          @{quoted.username}
        </span>
      </div>
      <div style={{ fontSize: "13px", lineHeight: 1.5, color: "var(--ui-text-strong)" }}>
        {quoted.content.length > 120 ? quoted.content.slice(0, 120) + "..." : quoted.content}
      </div>
      {quoted.image_url && (
        <img
          src={quoted.image_url}
          alt=""
          style={{ width: "100%", borderRadius: "10px", marginTop: "8px", maxHeight: "120px", objectFit: "cover" }}
        />
      )}
    </div>
  )
}

export default function PostCard({
  post,
  onLike,
  onRepost,
  onBookmark,
  onQuoteRepost,
  onOpenComments,
  onOpenProfile,
  onDelete,
  onShare,
  onReport,
  currentUserId,
  isNew,
  labels,
}: {
  post: Post
  onLike: (id: string) => void
  onRepost: (id: string) => void
  onBookmark: (id: string) => void
  onQuoteRepost: (post: Post) => void
  onOpenComments: (post: Post) => void
  onOpenProfile: (userId: string) => void
  onDelete?: (id: string) => void
  onShare: (post: Post) => void
  onReport?: (postId: string) => void
  currentUserId?: string | null
  isNew?: boolean
  labels: PostLabels
}) {
  const [showRepostMenu, setShowRepostMenu] = useState(false)
  const [showActionsMenu, setShowActionsMenu] = useState(false)
  const canDelete = !!onDelete && !!currentUserId && currentUserId === post.user_id

  return (
    <div
      style={{
        borderBottom: "1px solid var(--ui-border)",
        cursor: "pointer",
        animation: isNew ? "popIn 0.5s cubic-bezier(0.34,1.56,0.64,1)" : undefined,
      }}
      onClick={() => onOpenComments(post)}
    >
      {post.reposted && post.user_id !== "self" && (
        <div
          style={{
            display: "flex", alignItems: "center", gap: "6px",
            padding: "8px 20px 0 56px",
            fontSize: "12px", fontWeight: 600,
            color: "var(--ui-muted)",
            fontFamily: "var(--font-mono)",
          }}
        >
          <RepostIcon size={13} /> <span>{labels.youReposted}</span>
        </div>
      )}
      <div style={{ display: "flex", gap: "12px", padding: "14px 20px 0" }}>
        <div
          onClick={(e) => { e.stopPropagation(); onOpenProfile(post.user_id) }}
          style={{
            width: 44, height: 44, minWidth: 44,
            borderRadius: "50%",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "13px", fontWeight: 800, color: "#000",
            background: post.avatar_color,
            cursor: "pointer",
          }}
        >
          {post.avatar_initials}
        </div>
        <div style={{ flex: 1, minWidth: 0, paddingBottom: "14px" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: "6px", flexWrap: "wrap", marginBottom: "4px" }}>
            <span
              onClick={(e) => { e.stopPropagation(); onOpenProfile(post.user_id) }}
              style={{ fontWeight: 700, fontSize: "15px", letterSpacing: "-0.3px", cursor: "pointer" }}
            >
              {post.display_name}
            </span>
            <span style={{ color: "var(--ui-muted)", fontSize: "13px", fontFamily: "var(--font-mono)" }}>
              @{post.username}
            </span>
            <span style={{ color: "var(--ui-muted-25)", fontSize: "12px", fontFamily: "var(--font-mono)", marginLeft: "auto" }}>
              {timeAgo(post.created_at, labels)}
            </span>
            {(canDelete || onReport) && (
              <div style={{ position: "relative", marginLeft: "4px" }}>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    setShowRepostMenu(false)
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
                  aria-label={labels.postActions}
                  title={labels.postActions}
                >
                  <MoreIcon size={18} />
                </button>
                {showActionsMenu && (
                  <PostActionsMenu
                    canDelete={canDelete}
                    onDelete={canDelete ? () => onDelete?.(post.id) : undefined}
                    onShare={() => onShare(post)}
                    onReport={!canDelete ? () => onReport?.(post.id) : undefined}
                    onClose={() => setShowActionsMenu(false)}
                    labels={labels}
                  />
                )}
              </div>
            )}
          </div>
          <div style={{ fontSize: "15px", lineHeight: 1.6, whiteSpace: "pre-wrap", wordBreak: "break-word", marginBottom: "10px" }}>
            {post.content}
          </div>
          {post.image_url && (
            <img
              src={post.image_url}
              alt="Post image"
              style={{ width: "100%", borderRadius: "14px", marginBottom: "10px", maxHeight: "300px", objectFit: "cover" }}
            />
          )}
          {post.quoted_post && <QuotedPostPreview quoted={post.quoted_post} />}
          <div style={{ display: "flex", gap: "4px" }}>
            <button
              onClick={(e) => { e.stopPropagation(); onOpenComments(post) }}
              style={{
                display: "flex", alignItems: "center", gap: "5px",
                padding: "6px 10px", borderRadius: "100px", border: "none",
                background: "transparent", cursor: "pointer",
                fontFamily: "var(--font-mono)", fontSize: "12px", fontWeight: 500,
                color: "var(--ui-muted)",
              }}
            >
              <ReplyIcon /> {fmt(Number(post.comments_count))}
            </button>
            <div style={{ position: "relative" }}>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setShowActionsMenu(false)
                  setShowRepostMenu((v) => !v)
                }}
                style={{
                  display: "flex", alignItems: "center", gap: "5px",
                  padding: "6px 10px", borderRadius: "100px", border: "none",
                  background: "transparent", cursor: "pointer",
                  fontFamily: "var(--font-mono)", fontSize: "12px", fontWeight: 500,
                  color: post.reposted ? "var(--ui-success)" : "var(--ui-muted)",
                }}
              >
                <RepostIcon /> {fmt(Number(post.reposts_count))}
              </button>
              {showRepostMenu && (
                <RepostMenu
                  post={post}
                  onRepost={() => onRepost(post.id)}
                  onQuoteRepost={() => onQuoteRepost(post)}
                  onClose={() => setShowRepostMenu(false)}
                  labels={labels}
                />
              )}
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); onLike(post.id) }}
              style={{
                display: "flex", alignItems: "center", gap: "5px",
                padding: "6px 10px", borderRadius: "100px", border: "none",
                background: "transparent", cursor: "pointer",
                fontFamily: "var(--font-mono)", fontSize: "12px", fontWeight: 500,
                color: post.liked ? "var(--ui-danger)" : "var(--ui-muted)",
              }}
            >
              <HeartIcon filled={post.liked} /> {fmt(Number(post.likes_count))}
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); onBookmark(post.id) }}
              style={{
                display: "flex", alignItems: "center", gap: "5px",
                padding: "6px 10px", borderRadius: "100px", border: "none",
                background: "transparent", cursor: "pointer",
                fontFamily: "var(--font-mono)", fontSize: "12px", fontWeight: 500,
                color: post.bookmarked ? "var(--ui-primary)" : "var(--ui-muted)",
              }}
            >
              <BookmarkIcon filled={post.bookmarked} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
