"use client"

import { useState, useRef, useEffect, useMemo } from "react"
import { PostEmbedsBlock } from "@/components/post-embeds"
import { trackPostEvent, usePostVisibilityTracking } from "@/lib/events/track"
import { extractPostEmbeds, summarizePostEmbed } from "@/lib/post-embeds"
import { HeartIcon, RepostIcon, ReplyIcon, BookmarkIcon, QuoteIcon, MoreIcon } from "./icons"
import UserAvatar from "./user-avatar"
import PostActionsMenu from "./post-actions-menu"
import PostPollCard from "./post-poll"
import PostMediaGallery from "./post-media-gallery"
import type { Post } from "@/lib/types"
import { sanitizeRenderableMediaUrl } from "@/lib/media-url"

export type PostLabels = {
  youReposted: string
  undoRepost: string
  repost: string
  quotePost: string
  readMore: string
  now: string
  minutesShort: string
  hoursShort: string
  daysShort: string
  postActions: string
  deletePostAction: string
  sharePost: string
  factCheckPost: string
  hidePostAction: string
  reportPost: string
  vote: string
  votes: string
  showWidget: string
  hideWidget: string
  openSource: string
  unsupportedWidget: string
}

const MAX_PREVIEW_CHARS = 100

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

function QuotedPostPreview({ quoted }: { quoted: Post["quoted_post"] }) {
  const parsedQuoted = extractPostEmbeds(quoted?.content ?? "")
  const quotedText = parsedQuoted.content || (parsedQuoted.embeds[0] ? summarizePostEmbed(parsedQuoted.embeds[0]) : "")
  if (!quoted) return null
  const safeQuotedImageUrl = sanitizeRenderableMediaUrl(quoted.image_url)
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
        <UserAvatar
          src={quoted.avatar_url}
          initials={quoted.avatar_initials}
          color={quoted.avatar_color}
          size={18}
        />
        <span style={{ fontSize: "13px", fontWeight: 700 }}>{quoted.display_name}</span>
        <span style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
          @{quoted.username}
        </span>
      </div>
      {quotedText && (
        <div style={{ fontSize: "13px", lineHeight: 1.5, color: "var(--ui-text-strong)" }}>
          {quotedText.length > 120 ? quotedText.slice(0, 120) + "..." : quotedText}
        </div>
      )}
      {safeQuotedImageUrl && (
        <img
          src={safeQuotedImageUrl}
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
  onFactCheck,
  onHide,
  onReport,
  onVotePoll,
  isPollVotePending,
  currentUserId,
  isNew,
  truncateContent,
  labels,
}: {
  post: Post
  onLike: (id: string) => void
  onRepost: (id: string) => void
  onBookmark: (id: string) => void
  onQuoteRepost: (post: Post) => void
  onOpenComments: (post: Post) => void
  onOpenProfile: (userId: string, username?: string, sourcePostId?: string) => void
  onDelete?: (id: string) => void
  onShare: (post: Post) => void
  onFactCheck?: (post: Post) => void
  onHide?: (postId: string) => void
  onReport?: (postId: string) => void
  onVotePoll?: (postId: string, optionId: string) => void
  isPollVotePending?: boolean
  currentUserId?: string | null
  isNew?: boolean
  truncateContent?: boolean
  labels: PostLabels
}) {
  const [showRepostMenu, setShowRepostMenu] = useState(false)
  const [showActionsMenu, setShowActionsMenu] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const parsedContent = useMemo(() => extractPostEmbeds(post.content), [post.content])
  const displayContent = parsedContent.content
  const canDelete = !!onDelete && !!currentUserId && currentUserId === post.user_id
  const canRepost = post.community === null
  const hasActionsMenu = Boolean(canDelete || onHide || onReport || onFactCheck)
  const shouldTruncate = Boolean(truncateContent && displayContent.length > MAX_PREVIEW_CHARS)
  const contentPreview = shouldTruncate ? displayContent.slice(0, MAX_PREVIEW_CHARS).trimEnd() : displayContent
  const trackingEnabled = Boolean(currentUserId)

  usePostVisibilityTracking(post.id, cardRef, trackingEnabled)

  return (
    <div
      ref={cardRef}
      data-ru-font="text"
      style={{
        borderBottom: "1px solid var(--ui-border)",
        cursor: "pointer",
        fontFamily: "var(--font-sans)",
        animation: isNew ? "popIn 0.5s cubic-bezier(0.34,1.56,0.64,1)" : undefined,
      }}
      onClick={() => {
        if (trackingEnabled) {
          trackPostEvent({ postId: post.id, eventType: "open_post" }, { minIntervalMs: 3_000 })
        }
        onOpenComments(post)
      }}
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
          onClick={(e) => { e.stopPropagation(); onOpenProfile(post.user_id, post.username, post.id) }}
        >
          <UserAvatar
            src={post.avatar_url}
            initials={post.avatar_initials}
            color={post.avatar_color}
            size={44}
            alt={post.display_name}
            style={{ cursor: "pointer" }}
          />
        </div>
        <div style={{ flex: 1, minWidth: 0, paddingBottom: "14px" }}>
          <div style={{ position: "relative", paddingRight: hasActionsMenu ? "38px" : 0, marginBottom: "4px" }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: "6px", flexWrap: "wrap", minWidth: 0, flex: 1 }}>
                <span
                  onClick={(e) => { e.stopPropagation(); onOpenProfile(post.user_id, post.username, post.id) }}
                  style={{ fontWeight: 700, fontSize: "15px", letterSpacing: "-0.3px", cursor: "pointer" }}
                >
                  {post.display_name}
                </span>
                <span style={{ color: "var(--ui-muted)", fontSize: "13px", fontFamily: "var(--font-mono)", overflowWrap: "anywhere" }}>
                  @{post.username}
                </span>
                {post.community && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      minHeight: "22px",
                      padding: "0 8px",
                      borderRadius: "999px",
                      background: "var(--ui-surface)",
                      color: "var(--ui-primary)",
                      fontSize: "11px",
                      fontWeight: 700,
                    }}
                  >
                    {post.community.name}
                  </span>
                )}
              </div>
              <span style={{ color: "var(--ui-muted-25)", fontSize: "12px", fontFamily: "var(--font-mono)", flexShrink: 0 }}>
                {timeAgo(post.created_at, labels)}
              </span>
            </div>
            {hasActionsMenu && (
              <div style={{ position: "absolute", top: "-4px", right: 0 }}>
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
                    onFactCheck={onFactCheck ? () => onFactCheck(post) : undefined}
                    onHide={!canDelete ? () => onHide?.(post.id) : undefined}
                    onReport={!canDelete ? () => onReport?.(post.id) : undefined}
                    onClose={() => setShowActionsMenu(false)}
                    labels={labels}
                    position="bottom-right"
                  />
                )}
              </div>
            )}
          </div>
          {contentPreview && (
            <div style={{ fontSize: "15px", lineHeight: 1.6, whiteSpace: "pre-wrap", wordBreak: "break-word", marginBottom: "10px" }}>
              {contentPreview}
              {shouldTruncate && (
                <>
                  {"... "}
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation()
                      onOpenComments(post)
                    }}
                    style={{
                      border: "none",
                      background: "transparent",
                      padding: 0,
                      margin: 0,
                      color: "var(--ui-primary)",
                      fontFamily: "var(--font-sans)",
                      fontSize: "15px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {labels.readMore}
                  </button>
                </>
              )}
            </div>
          )}
          <PostEmbedsBlock
            content={post.content}
            labels={{
              showWidget: labels.showWidget,
              hideWidget: labels.hideWidget,
              openSource: labels.openSource,
              unsupportedWidget: labels.unsupportedWidget,
            }}
          />
          <PostMediaGallery post={post} maxHeight={300} />
          {post.quoted_post && <QuotedPostPreview quoted={post.quoted_post} />}
          {post.poll && onVotePoll && (
            <PostPollCard
              poll={post.poll}
              onVote={(optionId) => onVotePoll(post.id, optionId)}
              isSubmitting={isPollVotePending}
              labels={{ vote: labels.vote, votes: labels.votes }}
            />
          )}
          <div style={{ display: "flex", gap: "4px" }}>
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
                  if (!canRepost) return
                  setShowActionsMenu(false)
                  setShowRepostMenu((v) => !v)
                }}
                style={{
                  display: "flex", alignItems: "center", gap: "5px",
                  padding: "6px 10px", borderRadius: "100px", border: "none",
                  background: "transparent", cursor: canRepost ? "pointer" : "default",
                  fontFamily: "var(--font-mono)", fontSize: "12px", fontWeight: 500,
                  color: canRepost ? (post.reposted ? "var(--ui-success)" : "var(--ui-muted)") : "var(--ui-muted-2)",
                  opacity: canRepost ? 1 : 0.6,
                }}
              >
                <RepostIcon /> {fmt(Number(post.reposts_count))}
              </button>
              {showRepostMenu && canRepost && (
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
